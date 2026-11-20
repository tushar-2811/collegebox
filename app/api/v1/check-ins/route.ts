import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { getDatabase, withTransaction } from "@/lib/db/mongodb";
import { collections } from "@/lib/db/models";
import { classifyCheckIn, locationSchema } from "@/lib/domain/attendance";
import { locationSignalsSchema, locationSuspicion } from "@/lib/domain/location-integrity";
import type { GeoPoint } from "@/lib/domain/types";
import { decryptLocation, encryptLocation } from "@/lib/security/location";
import { claimOpenSession } from "@/lib/data/session-lifecycle";
import { countEvent } from "@/lib/analytics/funnel";
import { withApiGuard } from "@/lib/security/api-guard";
import { deviceHash, readDeviceToken, rememberDevice } from "@/lib/security/device";
import { checkInStanding } from "@/lib/data/check-in-standing";
import { bluetoothSightingsSchema, matchBluetoothSightings } from "@/lib/domain/bluetooth-proximity";
import { bluetoothKeyOf } from "@/lib/data/bluetooth-session";

const codeSchema = z.string().regex(/^\d{6}$/);
// Students check in with the six-digit code, or straight from the "Class is live" card with the session's id unless the
// teacher requires the code.
const checkInSchema = z.object({
  code: codeSchema.optional(),
  sessionId: z.string().refine(ObjectId.isValid).optional(),
  location: locationSchema.nullable(),
  signals: locationSignalsSchema.nullable().optional(),
  // From the mobile app in a Bluetooth session: the CollegeBox broadcasts its phone heard while scanning.
  bluetooth: bluetoothSightingsSchema.nullable().optional(),
}).refine((input) => Boolean(input.code) !== Boolean(input.sessionId), "Send either a code or a session.");
type SessionLookup = { code: string } | { sessionId: string };
const CODE_REQUIRED = "Your teacher has asked everyone to type the code shown in class.";
const MANUAL_SESSION = "Your teacher is marking attendance for this class themselves. You don't need to check in.";
const APP_REQUIRED = "This class checks attendance by Bluetooth. Open the CollegeBox app on your phone to check in.";
const BLUETOOTH_NOT_FOUND = "Your phone couldn't hear your teacher's phone. Make sure Bluetooth is on, move closer to the front, and try again.";

async function findEligibleSession(lookup: SessionLookup, userId: ObjectId, institutionId: ObjectId) {
  const database = await getDatabase();
  const data = collections(database);
  const session = await data.attendanceSessions.findOne({ institutionId, ...("code" in lookup ? { code: lookup.code } : { _id: new ObjectId(lookup.sessionId) }), state: "OPEN", closesAt: { $gt: new Date() } });
  if (!session) return closedOrWrong(data, lookup, institutionId);
  // In manual attendance the teacher marks everyone from the roster; students don't check in.
  if (session.locationMode === "MANUAL") return { error: MANUAL_SESSION, code: "MANUAL_SESSION", reason: "manual_session" } as const;
  // Bluetooth already proves the student is in the room, so the code requirement only applies to GPS sessions.
  if ("sessionId" in lookup && session.requireCode && session.locationMode !== "BLUETOOTH") return { error: CODE_REQUIRED, code: "CODE_REQUIRED", reason: "code_required" } as const;
  const [membership, enrollment, attendanceRecord] = await Promise.all([
    data.memberships.findOne({
      institutionId,
      userId,
      role: "student",
      status: "APPROVED",
      "studentProfile.programId": session.programId,
      "studentProfile.batchId": session.batchId,
      "studentProfile.termId": session.termId,
      "studentProfile.domainId": session.domainId,
      "studentProfile.classId": session.classId,
    }),
    data.studentEnrollments.findOne({
      institutionId,
      programId: session.programId,
      batchId: session.batchId,
      termId: session.termId,
      domainId: session.domainId,
      classId: session.classId,
      userId,
      status: "APPROVED",
    }),
    data.attendanceRecords.findOne({ institutionId, sessionId: session._id, studentId: userId }),
  ]);
  if (!membership || !enrollment || !attendanceRecord || !attendanceRecord.enrollmentId.equals(enrollment._id)) {
    return { error: "This session does not match your approved program, batch, semester, and class.", reason: "not_on_roster" } as const;
  }
  return { attendanceRecord, database, enrollment, session } as const;
}

// "Attendance closed 2 min ago" when the class did take attendance today, so the student knows they were late rather
// than wondering whether they typed the code wrong.
async function closedOrWrong(data: ReturnType<typeof collections>, lookup: SessionLookup, institutionId: ObjectId): Promise<{ error: string; reason: string; code?: "SESSION_CLOSED" }> {
  const recent = new Date(Date.now() - 12 * 60 * 60_000);
  const closed = await data.attendanceSessions.findOne({ institutionId, ...("code" in lookup ? { code: lookup.code } : { _id: new ObjectId(lookup.sessionId) }), closesAt: { $gt: recent } }, { sort: { closesAt: -1 }, projection: { closesAt: 1, closedAt: 1, state: 1 } });
  if (!closed) return "code" in lookup
    ? { error: "That code doesn't match any class taking attendance. Check the six digits your teacher is showing.", reason: "code_wrong" }
    : { error: "Attendance for this class has closed.", code: "SESSION_CLOSED", reason: "class_closed" };
  return { error: `Attendance for this class closed ${closedAgo((closed.closedAt ?? closed.closesAt).getTime())}.`, code: "SESSION_CLOSED", reason: "class_closed" };
}

function closedAgo(at: number) {
  const minutes = Math.max(0, Math.round((Date.now() - at) / 60_000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  return `${hours} ${hours === 1 ? "hour" : "hours"} ago`;
}

// The student's last check-in location in the past few hours, for the "faster than a car" check.
async function previousCheckIn(data: ReturnType<typeof collections>, institutionId: ObjectId, userId: ObjectId) {
  const evidence = await data.locationEvidence.findOne({ institutionId, actorId: userId, evidenceType: "STUDENT_CHECK_IN", createdAt: { $gt: new Date(Date.now() - 6 * 60 * 60_000) } }, { sort: { createdAt: -1 } });
  if (!evidence) return null;
  try { return { location: decryptLocation(evidence.encryptedLocation) as GeoPoint, at: evidence.createdAt }; } catch { return null; }
}

// Counts why a check-in didn't go through, for the operator's funnel, then answers the student.
async function failed(institutionId: ObjectId, reason: string, response: Response) {
  await countEvent({ institutionId, event: "check_in_failed", reason, role: "student" });
  return response;
}

function lookupError(result: { error: string; code?: string }) {
  if (result.code === "SESSION_CLOSED") return NextResponse.json({ error: result.error, code: result.code }, { status: 410 });
  return result.code ? NextResponse.json({ error: result.error, code: result.code }, { status: 403 }) : NextResponse.json({ error: result.error }, { status: 404 });
}

async function findSession(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in to check in." }, { status: 401 });
  if (user.role !== "student") return NextResponse.json({ error: "Only students can check in." }, { status: 403 });
  if (!user.activeInstitutionId) return NextResponse.json({ error: "Complete student onboarding before checking in." }, { status: 403 });
  const search = new URL(request.url).searchParams;
  const code = search.get("code") ?? "";
  const sessionId = search.get("session") ?? "";
  if (sessionId ? !ObjectId.isValid(sessionId) : !codeSchema.safeParse(code).success) return NextResponse.json({ error: "Enter a valid six-digit code." }, { status: 400 });
  const institutionId = new ObjectId(user.activeInstitutionId);
  const result = await findEligibleSession(sessionId ? { sessionId } : { code }, new ObjectId(user.id), institutionId);
  if (result.error !== undefined) return failed(institutionId, result.reason, lookupError({ error: result.error, code: result.code }));
  return NextResponse.json({ session: { id: result.session._id.toString(), proximity: result.session.locationMode ?? "GPS", program: result.session.programName, batch: result.session.batchLabel, term: result.session.termName, domain: result.session.domainName, className: result.session.className, classCode: result.session.classCode, sessionType: result.session.sessionType ?? "LECTURE", labGroupName: result.session.labGroupName ?? null, subject: result.session.subjectName ?? null, teacher: result.session.teacherName, closesAt: result.session.closesAt } });
}

async function submitCheckIn(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in to check in." }, { status: 401 });
  if (user.role !== "student") return NextResponse.json({ error: "Only students can check in." }, { status: 403 });
  if (!user.activeInstitutionId) return NextResponse.json({ error: "Complete student onboarding before checking in." }, { status: 403 });
  const parsed = checkInSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid check-in details." }, { status: 400 });

  const userId = new ObjectId(user.id);
  const institutionId = new ObjectId(user.activeInstitutionId);
  const result = await findEligibleSession(parsed.data.sessionId ? { sessionId: parsed.data.sessionId } : { code: parsed.data.code! }, userId, institutionId);
  if (result.error !== undefined) return failed(institutionId, result.reason, lookupError({ error: result.error, code: result.code }));
  const { attendanceRecord, database, session } = result;
  const data = collections(database);
  if (attendanceRecord.status !== "NOT_MARKED") {
    return failed(institutionId, "already_recorded", NextResponse.json({ error: "Your attendance is already recorded for this session." }, { status: 409 }));
  }

  let outcome: ReturnType<typeof classifyCheckIn>;
  if (session.locationMode === "BLUETOOTH") {
    // Bluetooth only: no match leaves the student unmarked so they can move closer and try again.
    if (!parsed.data.bluetooth) return failed(institutionId, "bluetooth_app_required", NextResponse.json({ error: APP_REQUIRED, code: "APP_REQUIRED" }, { status: 403 }));
    const key = bluetoothKeyOf(session);
    const proximity = key ? matchBluetoothSightings(key, parsed.data.bluetooth) : { matched: false as const, reason: "no_collegebox_signal" as const };
    if (!proximity.matched) return failed(institutionId, `bluetooth_${proximity.reason}`, NextResponse.json({ error: BLUETOOTH_NOT_FOUND, code: "BLUETOOTH_NOT_FOUND" }, { status: 422 }));
    outcome = { status: "PRESENT_VERIFIED", reason: "BLUETOOTH_VERIFIED", distanceMetres: null };
  } else {
  const teacherEvidence = session.teacherLocationEvidenceId ? await data.locationEvidence.findOne({ _id: session.teacherLocationEvidenceId, institutionId, sessionId: session._id, evidenceType: "TEACHER_ANCHOR" }) : null;
  const teacherLocation = teacherEvidence ? decryptLocation(teacherEvidence.encryptedLocation) as GeoPoint : null;
  outcome = classifyCheckIn({ teacherLocation, studentLocation: parsed.data.location });
  // A location that looks faked goes to the teacher instead of being verified automatically.
  if (outcome.status === "PRESENT_VERIFIED" || outcome.reason === "OUTSIDE_THRESHOLD") {
    const suspicion = locationSuspicion({ location: parsed.data.location, signals: parsed.data.signals, previous: await previousCheckIn(data, institutionId, userId) });
    if (suspicion) {
      outcome = { status: "PRESENT_UNVERIFIED", reason: "LOCATION_SUSPICIOUS", distanceMetres: outcome.distanceMetres };
      await countEvent({ institutionId, event: "check_in_failed", reason: `fake_location_${suspicion}`, role: "student" });
    }
  }
  }
  const device = readDeviceToken(request);
  const hash = deviceHash(device.token);
  const now = new Date();
  const record = await withTransaction(async (transactionDatabase, transaction) => {
    const transactionData = collections(transactionDatabase);
    // Claiming the session serializes check-ins for it, so two check-ins from one phone cannot both pass this check.
    if (!await claimOpenSession(transactionDatabase, transaction, institutionId, session._id)) return null;
    const sameDevice = await transactionData.attendanceRecords.findOne({ institutionId, sessionId: session._id, deviceHash: hash, studentId: { $ne: userId } }, { session: transaction, projection: { _id: 1 } });
    if (sameDevice) outcome = { status: "PRESENT_UNVERIFIED", reason: "SHARED_DEVICE", distanceMetres: outcome.distanceMetres };
    const updatedRecord = await transactionData.attendanceRecords.findOneAndUpdate(
      { institutionId, sessionId: session._id, studentId: userId, status: "NOT_MARKED" },
      { $set: { status: outcome.status, reason: outcome.reason, distanceMetres: outcome.distanceMetres, deviceHash: hash, checkedInAt: now, updatedAt: now } },
      { returnDocument: "after", session: transaction },
    );
    if (!updatedRecord) return null;
    if (parsed.data.location && session.locationMode !== "BLUETOOTH") {
      await transactionData.locationEvidence.insertOne(
        { institutionId, sessionId: session._id, attendanceRecordId: updatedRecord._id, actorId: userId, evidenceType: "STUDENT_CHECK_IN", encryptedLocation: encryptLocation(parsed.data.location), accuracyMetres: parsed.data.location.accuracyMetres, createdAt: now, expiresAt: new Date(now.getTime() + 30 * 24 * 60 * 60_000) },
        { session: transaction },
      );
    }
    await transactionData.auditEvents.insertOne(
      { institutionId, actorId: userId, action: "STUDENT_CHECKED_IN", resourceType: "attendanceRecord", resourceId: updatedRecord._id, after: { status: outcome.status, reason: outcome.reason, distanceMetres: outcome.distanceMetres }, createdAt: now },
      { session: transaction },
    );
    return updatedRecord;
  });
  if (!record) return failed(institutionId, "closed_while_checking_in", NextResponse.json({ error: "Attendance closed while you were checking in.", code: "SESSION_CLOSED" }, { status: 409 }));
  // The standing is a nicety for the success screen; a failure to compute it never fails the check-in.
  const standing = await checkInStanding(database, session, userId, outcome.status).catch(() => null);
  return rememberDevice(NextResponse.json({ ...outcome, standing }, { status: 201 }), device);
}

export const GET = withApiGuard(findSession, { limit: 30 });
export const POST = withApiGuard(submitCheckIn, { limit: 15 });
