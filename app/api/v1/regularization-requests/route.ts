import { NextResponse } from "next/server";
import { MongoServerError, ObjectId } from "mongodb";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { getDatabase, withTransaction } from "@/lib/db/mongodb";
import { collections } from "@/lib/db/models";
import { canRequestRegularization, regularizationBlockMessages } from "@/lib/domain/regularization";
import { countPendingRegularizations } from "@/lib/data/regularization";
import { withApiGuard } from "@/lib/security/api-guard";

const requestSchema = z.object({
  // One subject at a time: every record must be from sessions of the same subject and class type.
  recordIds: z.array(z.string().refine(ObjectId.isValid)).min(1).max(60).optional(),
  // Single-record form kept for the History page.
  recordId: z.string().refine(ObjectId.isValid).optional(),
  reason: z.string().trim().min(10, "Explain in at least 10 characters why you were present.").max(500),
  // The Regularize page lets students tick classes of several subjects; each subject and type becomes its own request.
  splitBySubject: z.boolean().default(false),
}).refine((input) => Boolean(input.recordIds?.length) !== Boolean(input.recordId), "Choose the classes to regularize.");

async function requestRegularization(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in to request regularization." }, { status: 401 });
  if (user.role !== "student" || !user.onboardingComplete || !user.activeInstitutionId) return NextResponse.json({ error: "Only approved students can request regularization." }, { status: 403 });
  const parsed = requestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Enter a valid reason." }, { status: 400 });

  const data = collections(await getDatabase());
  const institutionId = new ObjectId(user.activeInstitutionId);
  const studentId = new ObjectId(user.id);
  const recordIds = [...new Set(parsed.data.recordIds ?? [parsed.data.recordId!])].map((value) => new ObjectId(value));
  const [records, membership] = await Promise.all([
    data.attendanceRecords.find({ _id: { $in: recordIds }, institutionId, studentId }).toArray(),
    data.memberships.findOne({ institutionId, userId: studentId, role: "student", status: "APPROVED" }),
  ]);
  if (records.length !== recordIds.length || !membership?.studentProfile) return NextResponse.json({ error: "Attendance record not found." }, { status: 404 });
  const sessions = await data.attendanceSessions.find({ institutionId, _id: { $in: records.map((record) => record.sessionId) } }).toArray();
  const sessionMap = new Map(sessions.map((session) => [session._id.toString(), session]));
  if (sessions.length !== new Set(records.map((record) => record.sessionId.toString())).size) return NextResponse.json({ error: "Attendance record not found." }, { status: 404 });
  const subjectKey = (session: (typeof sessions)[number]) => `${session.subjectId ?? "none"}:${session.sessionType ?? "LECTURE"}`;
  const subjects = new Set(sessions.map(subjectKey));
  if (subjects.size !== 1 && !parsed.data.splitBySubject) return NextResponse.json({ error: "Request one subject at a time (lectures and labs separately)." }, { status: 409 });

  const previous = await data.regularizationRequests.find({ institutionId, recordId: { $in: recordIds } }, { projection: { recordId: 1, attempt: 1, status: 1 } }).toArray();
  const currentTermId = membership.studentProfile.termId.toString();
  const items: { record: (typeof records)[number]; session: (typeof sessions)[number]; attempt: number }[] = [];
  const failures: { recordId: string; error: string }[] = [];
  for (const record of records) {
    const session = sessionMap.get(record.sessionId.toString())!;
    const eligibility = canRequestRegularization({ recordStatus: record.status, sessionState: session.state, sessionTermId: session.termId.toString(), currentTermId, previous: previous.filter((request) => request.recordId.equals(record._id)) });
    if (eligibility.ok) items.push({ record, session, attempt: eligibility.attempt });
    else failures.push({ recordId: record._id.toString(), error: regularizationBlockMessages[eligibility.reason] });
  }
  // All-or-nothing, so a request never silently drops some of the classes the student chose.
  if (failures.length) return NextResponse.json({ error: failures.length === 1 && records.length === 1 ? failures[0].error : `${failures.length} of the selected classes can't be regularized: ${failures[0].error}`, failures }, { status: 409 });

  const now = new Date();
  const groupIds = new Map([...subjects].map((key) => [key, new ObjectId()]));
  try {
    await withTransaction(async (transactionDatabase, transaction) => {
      const transactionData = collections(transactionDatabase);
      const documents = items.map(({ record, session, attempt }) => ({
        _id: new ObjectId(), institutionId, recordId: record._id, sessionId: session._id, studentId, teacherId: session.teacherId, termId: session.termId,
        attempt, reason: parsed.data.reason, groupId: groupIds.get(subjectKey(session))!, subjectId: session.subjectId ?? null, sessionType: session.sessionType ?? "LECTURE" as const, status: "PENDING" as const, createdAt: now, updatedAt: now,
      }));
      await transactionData.regularizationRequests.insertMany(documents, { session: transaction });
      await transactionData.auditEvents.insertMany(documents.map((document) => ({
        institutionId, actorId: studentId, action: "REGULARIZATION_REQUESTED", resourceType: "regularizationRequest", resourceId: document._id,
        after: { recordId: document.recordId, attempt: document.attempt, status: "PENDING", groupId: document.groupId }, createdAt: now,
      })), { session: transaction });
      return true;
    });
  } catch (error) {
    // Unique indexes allow one pending request per record and two attempts in total.
    if (error instanceof MongoServerError && error.code === 11000) return NextResponse.json({ error: regularizationBlockMessages.PENDING_EXISTS }, { status: 409 });
    throw error;
  }
  const groups = [...groupIds].map(([key, groupId]) => {
    const inGroup = items.filter((item) => subjectKey(item.session) === key);
    return { groupId: groupId.toString(), subject: inGroup[0].session.subjectName ?? "Subject", sessionType: inGroup[0].session.sessionType ?? "LECTURE", requested: inGroup.length };
  });
  return NextResponse.json({ groupId: groups[0].groupId, groups, requested: items.length, status: "PENDING" }, { status: 201 });
}

async function pendingCount() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  return NextResponse.json({ pending: await countPendingRegularizations(user) });
}

export const GET = withApiGuard(pendingCount, { limit: 60 });
export const POST = withApiGuard(requestRegularization, { limit: 10 });
