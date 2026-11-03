import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { getDatabase, withTransaction } from "@/lib/db/mongodb";
import { collections } from "@/lib/db/models";
import { canReviewAttendance } from "@/lib/domain/access-policy";
import { currentTermId } from "@/lib/data/current-term";
import { withApiGuard } from "@/lib/security/api-guard";
import { afterResponse } from "@/lib/server/after-response";
import { notifyAttendanceReviews } from "@/lib/push/decision-notices";

const inputSchema = z.object({
  recordIds: z.array(z.string().refine(ObjectId.isValid)).min(1).max(500),
  status: z.enum(["PRESENT_MANUAL", "ABSENT"]).default("PRESENT_MANUAL"),
  reason: z.string().trim().min(2).max(200).optional(),
});

// Marks several students in one session present at once: the live roster's one-tap Approve and "Approve all in review"
// (sent after the teacher's Undo window), and the manual-attendance roster's Mark present / Mark absent. Same rules as a
// single review: own session in the current semester, or an administrator; marking present after closing counts as a
// teacher regularization; open requests for those records close. Marking absent never overrides a location-verified
// check-in, and after closing applies only to check-ins still waiting for review.
async function markPresent(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  if (!user.activeInstitutionId || !user.onboardingComplete) return NextResponse.json({ error: "No active college membership" }, { status: 403 });
  const { id } = await params;
  if (!ObjectId.isValid(id)) return NextResponse.json({ error: "Invalid session" }, { status: 400 });
  const parsed = inputSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Choose between 1 and 500 students." }, { status: 400 });
  const institutionId = new ObjectId(user.activeInstitutionId);
  const sessionId = new ObjectId(id);
  const data = collections(await getDatabase());
  const session = await data.attendanceSessions.findOne({ _id: sessionId, institutionId });
  if (!session || session.state === "CANCELLED") return NextResponse.json({ error: "Session not found" }, { status: 404 });
  if (!canReviewAttendance(user.role, session.teacherId.toString(), user.id, session.termId.toString(), await currentTermId(data, institutionId, session.batchId))) return NextResponse.json({ error: "Not authorized" }, { status: 403 });
  const recordIds = [...new Set(parsed.data.recordIds)].map((recordId) => new ObjectId(recordId));
  const actorId = new ObjectId(user.id);
  const status = parsed.data.status;
  const absent = status === "ABSENT";
  // After closing, absent is only a review decision on a check-in still waiting for one.
  const reviewOnly = absent && session.state !== "OPEN";
  const reason = parsed.data.reason ?? (reviewOnly ? "Not confirmed by teacher in review." : absent ? "Marked absent by teacher in class." : "Confirmed by teacher in class.");

  const marked = await withTransaction(async (database, transaction) => {
    const transactionData = collections(database);
    const now = new Date();
    // Already-present records are left alone, so a repeated request changes nothing.
    const records = await transactionData.attendanceRecords.find({ _id: { $in: recordIds }, institutionId, sessionId, status: { $in: reviewOnly ? ["PRESENT_UNVERIFIED"] : absent ? ["NOT_MARKED", "PRESENT_UNVERIFIED", "PRESENT_MANUAL"] : ["NOT_MARKED", "ABSENT", "PRESENT_UNVERIFIED"] } }, { session: transaction }).toArray();
    if (!records.length) return [];
    const ids = records.map((record) => record._id);
    const regularized = session.state === "CLOSED" && !absent ? { regularizedAt: now, regularizedBy: "TEACHER" as const } : {};
    await transactionData.attendanceRecords.updateMany({ _id: { $in: ids }, institutionId }, { $set: { status, reason, reviewedBy: actorId, reviewedAt: now, updatedAt: now, ...regularized } }, { session: transaction });
    await transactionData.regularizationRequests.updateMany({ institutionId, recordId: { $in: ids }, status: "PENDING" }, { $set: { status: "CLOSED", decidedBy: actorId, decidedAt: now, decisionNote: "Closed by a direct attendance review.", updatedAt: now } }, { session: transaction });
    await transactionData.auditEvents.insertMany(records.map((record) => ({ institutionId, actorId, action: "ATTENDANCE_RECORD_UPDATED", resourceType: "attendanceRecord", resourceId: record._id, before: { status: record.status, reason: record.reason ?? null }, after: { status, reason }, createdAt: now })), { session: transaction });
    return records;
  });
  // Tell students whose check-in was waiting for review, or whose attendance changed after class; not the live
  // marks of a manual session.
  const decided = marked.filter((record) => record.status === "PRESENT_UNVERIFIED" || session.state === "CLOSED").map((record) => record._id);
  if (decided.length) afterResponse(async () => notifyAttendanceReviews(await getDatabase(), institutionId, actorId, decided), "Review notifications failed");
  return NextResponse.json({ marked: marked.length });
}

export const POST = withApiGuard(markPresent, { limit: 60, recentAdmin: true });
