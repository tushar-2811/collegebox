import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { getDatabase, withTransaction } from "@/lib/db/mongodb";
import { collections } from "@/lib/db/models";
import { finalizeSession } from "@/lib/data/session-lifecycle";
import { currentTermId } from "@/lib/data/current-term";
import { canReviewAttendance } from "@/lib/domain/access-policy";
import { withApiGuard } from "@/lib/security/api-guard";
import { pushPublicKey } from "@/lib/push/config";
import { notifySessionOpened } from "@/lib/push/send";
import { bluetoothBroadcast } from "@/lib/data/bluetooth-session";

// Close attendance, switch whether students must type the code (e.g. when the teacher suspects proxying), or remind
// students who haven't checked in yet.
const actionSchema = z.discriminatedUnion("action", [z.object({ action: z.literal("close") }), z.object({ action: z.literal("requireCode"), value: z.boolean() }), z.object({ action: z.literal("remind") })]);
// A reminder at most this often per session, so students aren't buzzed repeatedly.
const REMINDER_GAP_MS = 2 * 60 * 1000;
// A session started by mistake can be deleted for this long after it opened; after that it is part of the record.
const DELETE_WINDOW_MS = 24 * 60 * 60 * 1000;
const deletable = (session: { state: string; openedAt: Date }) => session.state !== "CANCELLED" && Date.now() - session.openedAt.getTime() < DELETE_WINDOW_MS;

async function authorizedSession(id: string) {
  const user = await getCurrentUser();
  if (!user) return { response: NextResponse.json({ error: "Not authenticated" }, { status: 401 }) } as const;
  if (!user.activeInstitutionId) return { response: NextResponse.json({ error: "No active college membership" }, { status: 403 }) } as const;
  if (!ObjectId.isValid(id)) return { response: NextResponse.json({ error: "Invalid session" }, { status: 400 }) } as const;
  const database = await getDatabase();
  const institutionId = new ObjectId(user.activeInstitutionId);
  let session = await collections(database).attendanceSessions.findOne({ _id: new ObjectId(id), institutionId });
  if (!session) return { response: NextResponse.json({ error: "Session not found" }, { status: 404 }) } as const;
  const ownsSession = user.role === "teacher" && session.teacherId?.toString() === user.id;
  const administersSession = user.role === "admin";
  if (!ownsSession && !administersSession) return { response: NextResponse.json({ error: "Not authorized" }, { status: 403 }) } as const;
  if (session.state === "OPEN" && session.closesAt <= new Date()) {
    await finalizeSession({ institutionId, sessionId: session._id, expiredOnly: true });
    session = await collections(database).attendanceSessions.findOne({ _id: session._id, institutionId });
    if (!session) return { response: NextResponse.json({ error: "Session not found" }, { status: 404 }) } as const;
  }
  return { user, database, session } as const;
}

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const result = await authorizedSession(id);
  if (result.response) return result.response;
  const data = collections(result.database);
  const records = await data.attendanceRecords.find({ institutionId: result.session.institutionId, sessionId: result.session._id }).sort({ createdAt: 1 }).toArray();
  const studentIds = records.map((record) => record.studentId).filter((value): value is ObjectId => value instanceof ObjectId);
  const [users, memberships] = await Promise.all([
    studentIds.length ? data.users.find({ _id: { $in: studentIds } }).toArray() : [],
    studentIds.length ? data.memberships.find({ institutionId: result.session.institutionId, userId: { $in: studentIds }, role: "student" }).toArray() : [],
  ]);
  const userMap = new Map(users.map((user) => [user._id.toString(), user]));
  // For check-ins flagged SHARED_DEVICE, name the classmate who used the same phone (the hash itself is never sent).
  const rollByDevice = new Map<string, string[]>();
  for (const record of records) if (record.deviceHash) rollByDevice.set(record.deviceHash, [...(rollByDevice.get(record.deviceHash) ?? []), String(record.rollNumber ?? "")]);
  const membershipMap = new Map(memberships.map((membership) => [membership.userId.toString(), membership]));
  return NextResponse.json({
    canEdit: result.session.state !== "CANCELLED" && canReviewAttendance(result.user.role, result.session.teacherId.toString(), result.user.id, result.session.termId.toString(), await currentTermId(data, result.session.institutionId, result.session.batchId)),
    canDelete: deletable(result.session),
    // The broadcast key for the teacher who started it, while it's open, so their phone can (re)start broadcasting.
    bluetooth: result.session.state === "OPEN" && result.user.role === "teacher" && result.session.teacherId.toString() === result.user.id ? bluetoothBroadcast(result.session) : undefined,
    proximity: result.session.locationMode ?? "GPS",
    session: { id: result.session._id.toString(), requireCode: Boolean(result.session.requireCode), program: result.session.programName, batch: result.session.batchLabel, term: result.session.termName, domain: result.session.domainName, className: result.session.className, classCode: result.session.classCode, sessionType: result.session.sessionType ?? "LECTURE", labGroupName: result.session.labGroupName ?? null, subject: result.session.subjectName ? `${result.session.subjectName} (${result.session.subjectCode})` : null, teacher: result.session.teacherName, code: result.session.code, state: result.session.state, openedAt: result.session.openedAt, closesAt: result.session.closesAt, manual: result.session.locationMode === "MANUAL", manualReason: result.session.manualReason ?? null },
    roster: records.map((record) => { const student = userMap.get(record.studentId.toString()); const profile = membershipMap.get(record.studentId.toString())?.studentProfile; const name = String(student?.displayName ?? profile?.fullName ?? "Student"); return { id: record._id.toString(), name, rollNumber: String(profile?.rollNumber ?? ""), avatar: name.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase(), status: record.status, checkedInAt: record.checkedInAt instanceof Date ? record.checkedInAt.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }) : undefined, distanceMetres: record.distanceMetres, reason: record.reason, regularized: record.regularizedAt instanceof Date, sharedWith: record.reason === "SHARED_DEVICE" && record.deviceHash ? (rollByDevice.get(record.deviceHash) ?? []).filter((roll) => roll !== String(record.rollNumber ?? "")) : [] }; }),
  });
}

async function closeAttendanceSession(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const result = await authorizedSession(id);
  if (result.response) return result.response;
  const parsed = actionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Unsupported session action" }, { status: 400 });
  if (result.session.state === "CANCELLED") return NextResponse.json({ error: "Session was cancelled." }, { status: 409 });
  if (parsed.data.action === "requireCode") {
    if (result.session.state !== "OPEN") return NextResponse.json({ error: "Attendance is already closed." }, { status: 409 });
    const now = new Date();
    const data = collections(result.database);
    await data.attendanceSessions.updateOne({ _id: result.session._id, institutionId: result.session.institutionId }, { $set: { requireCode: parsed.data.value, updatedAt: now } });
    await data.auditEvents.insertOne({ institutionId: result.session.institutionId, actorId: new ObjectId(result.user.id), action: "SESSION_CODE_REQUIREMENT_CHANGED", resourceType: "attendanceSession", resourceId: result.session._id, before: { requireCode: Boolean(result.session.requireCode) }, after: { requireCode: parsed.data.value }, createdAt: now });
    return NextResponse.json({ ok: true, requireCode: parsed.data.value });
  }
  if (parsed.data.action === "remind") {
    if (result.session.state !== "OPEN") return NextResponse.json({ error: "Attendance is already closed." }, { status: 409 });
    if (result.session.locationMode === "MANUAL") return NextResponse.json({ error: "In manual attendance you mark students yourself, so there's no one to remind." }, { status: 409 });
    if (!pushPublicKey()) return NextResponse.json({ error: "Notifications aren't set up for this app yet." }, { status: 503 });
    const data = collections(result.database);
    const last = await data.auditEvents.findOne({ institutionId: result.session.institutionId, resourceType: "attendanceSession", resourceId: result.session._id, action: "SESSION_REMINDER_SENT" }, { sort: { createdAt: -1 }, projection: { createdAt: 1 } });
    const wait = last ? last.createdAt.getTime() + REMINDER_GAP_MS - Date.now() : 0;
    if (wait > 0) return NextResponse.json({ error: "A reminder was just sent. Try again in a minute or two.", retryAfterSeconds: Math.ceil(wait / 1000) }, { status: 429 });
    const sent = await notifySessionOpened(result.database, result.session.institutionId, result.session._id, new ObjectId(result.user.id), { reminder: true });
    return NextResponse.json({ ok: true, ...sent, retryAfterSeconds: REMINDER_GAP_MS / 1000 });
  }
  await finalizeSession({ institutionId: result.session.institutionId, sessionId: result.session._id, actorId: new ObjectId(result.user.id) });
  return NextResponse.json({ ok: true });
}

// Deletes a session started by mistake (wrong class, wrong subject, a test), with its attendance, open requests and
// location evidence, so it disappears from every student's record and report. Allowed for the teacher who ran it, or
// an administrator, within a day of it opening. The audit log keeps what was deleted.
async function deleteAttendanceSession(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const result = await authorizedSession(id);
  if (result.response) return result.response;
  const { session } = result;
  if (!deletable(session)) return NextResponse.json({ error: "Sessions can be deleted only within a day of starting. Edit students' attendance instead." }, { status: 409 });
  const removed = await withTransaction(async (database, transaction) => {
    const data = collections(database);
    const scope = { institutionId: session.institutionId, sessionId: session._id };
    // One operation at a time: a transaction's operations must not run in parallel.
    const students = await data.attendanceRecords.countDocuments(scope, { session: transaction });
    const present = await data.attendanceRecords.countDocuments({ ...scope, status: { $in: ["PRESENT_VERIFIED", "PRESENT_MANUAL", "PRESENT_UNVERIFIED"] } }, { session: transaction });
    const deleted = await data.attendanceSessions.deleteOne({ _id: session._id, institutionId: session.institutionId }, { session: transaction });
    if (!deleted.deletedCount) return null;
    await data.attendanceRecords.deleteMany(scope, { session: transaction });
    await data.regularizationRequests.deleteMany(scope, { session: transaction });
    await data.locationEvidence.deleteMany(scope, { session: transaction });
    await data.auditEvents.insertOne({
      institutionId: session.institutionId,
      actorId: new ObjectId(result.user.id),
      action: "ATTENDANCE_SESSION_DELETED",
      resourceType: "attendanceSession",
      resourceId: session._id,
      before: { state: session.state, className: session.className, subjectName: session.subjectName ?? null, teacherId: session.teacherId, openedAt: session.openedAt, students, present },
      after: null,
      createdAt: new Date(),
    }, { session: transaction });
    return { students };
  });
  if (!removed) return NextResponse.json({ error: "Session not found" }, { status: 404 });
  return NextResponse.json({ ok: true, ...removed });
}

export const PATCH = withApiGuard(closeAttendanceSession);
export const DELETE = withApiGuard(deleteAttendanceSession, { limit: 10, recentAdmin: true });
