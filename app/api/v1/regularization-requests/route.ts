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
  recordId: z.string().refine(ObjectId.isValid),
  reason: z.string().trim().min(10, "Explain in at least 10 characters why you were present.").max(500),
});

async function requestRegularization(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in to request regularization." }, { status: 401 });
  if (user.role !== "student" || !user.onboardingComplete || !user.activeInstitutionId) return NextResponse.json({ error: "Only approved students can request regularization." }, { status: 403 });
  const parsed = requestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Enter a valid reason." }, { status: 400 });

  const data = collections(await getDatabase());
  const institutionId = new ObjectId(user.activeInstitutionId);
  const studentId = new ObjectId(user.id);
  const recordId = new ObjectId(parsed.data.recordId);
  const [record, membership] = await Promise.all([
    data.attendanceRecords.findOne({ _id: recordId, institutionId, studentId }),
    data.memberships.findOne({ institutionId, userId: studentId, role: "student", status: "APPROVED" }),
  ]);
  if (!record) return NextResponse.json({ error: "Attendance record not found." }, { status: 404 });
  const session = await data.attendanceSessions.findOne({ _id: record.sessionId, institutionId });
  if (!session || !membership?.studentProfile) return NextResponse.json({ error: "Attendance record not found." }, { status: 404 });
  const previous = await data.regularizationRequests.find({ institutionId, recordId }, { projection: { attempt: 1, status: 1 } }).toArray();
  const eligibility = canRequestRegularization({
    recordStatus: record.status,
    sessionState: session.state,
    sessionTermId: session.termId.toString(),
    currentTermId: membership.studentProfile.termId.toString(),
    previous,
  });
  if (!eligibility.ok) return NextResponse.json({ error: regularizationBlockMessages[eligibility.reason] }, { status: 409 });

  const now = new Date();
  const requestId = new ObjectId();
  try {
    await withTransaction(async (transactionDatabase, transaction) => {
      const transactionData = collections(transactionDatabase);
      await transactionData.regularizationRequests.insertOne(
        { _id: requestId, institutionId, recordId, sessionId: session._id, studentId, teacherId: session.teacherId, termId: session.termId, attempt: eligibility.attempt, reason: parsed.data.reason, status: "PENDING", createdAt: now, updatedAt: now },
        { session: transaction },
      );
      await transactionData.auditEvents.insertOne(
        { institutionId, actorId: studentId, action: "REGULARIZATION_REQUESTED", resourceType: "regularizationRequest", resourceId: requestId, after: { recordId, attempt: eligibility.attempt, status: "PENDING" }, createdAt: now },
        { session: transaction },
      );
      return true;
    });
  } catch (error) {
    // Unique indexes allow one pending request per record and two attempts in total.
    if (error instanceof MongoServerError && error.code === 11000) return NextResponse.json({ error: regularizationBlockMessages.PENDING_EXISTS }, { status: 409 });
    throw error;
  }
  return NextResponse.json({ id: requestId.toString(), attempt: eligibility.attempt, status: "PENDING" }, { status: 201 });
}

async function pendingCount() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  return NextResponse.json({ pending: await countPendingRegularizations(user) });
}

export const GET = withApiGuard(pendingCount, { limit: 60 });
export const POST = withApiGuard(requestRegularization, { limit: 10 });
