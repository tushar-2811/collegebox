import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { getDatabase, withTransaction } from "@/lib/db/mongodb";
import { collections } from "@/lib/db/models";
import { canReviewAttendance } from "@/lib/domain/access-policy";
import { withApiGuard } from "@/lib/security/api-guard";
import { afterResponse } from "@/lib/server/after-response";
import { notifyAttendanceReviews } from "@/lib/push/decision-notices";

const inputSchema = z.object({
  recordIds: z.array(z.string().refine(ObjectId.isValid)).min(1).max(200),
  reason: z.string().trim().min(2, "Give a reason for marking these students present.").max(160),
});

class RegularizeConflict extends Error {}

// Teacher marks absent or awaiting-review students present for sessions they took this semester.
async function regularize(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  if ((user.role !== "teacher" && user.role !== "admin") || !user.onboardingComplete || !user.activeInstitutionId) return NextResponse.json({ error: "Only teachers can regularize attendance." }, { status: 403 });
  const parsed = inputSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Choose students and give a reason." }, { status: 400 });
  const institutionId = new ObjectId(user.activeInstitutionId);
  const actorId = new ObjectId(user.id);
  const recordIds = [...new Set(parsed.data.recordIds)].map((id) => new ObjectId(id));
  const data = collections(await getDatabase());
  const records = await data.attendanceRecords.find({ institutionId, _id: { $in: recordIds } }).toArray();
  if (records.length !== recordIds.length) return NextResponse.json({ error: "Some records were not found. Refresh and try again." }, { status: 404 });
  const sessions = await data.attendanceSessions.find({ institutionId, _id: { $in: [...new Set(records.map((record) => record.sessionId.toString()))].map((id) => new ObjectId(id)) } }).toArray();
  const sessionMap = new Map(sessions.map((session) => [session._id.toString(), session]));
  const batches = await data.batches.find({ institutionId, _id: { $in: sessions.map((session) => session.batchId) } }, { projection: { activeTermId: 1 } }).toArray();
  const currentTerm = new Map(batches.map((batch) => [batch._id.toString(), batch.activeTermId.toString()]));
  for (const record of records) {
    const session = sessionMap.get(record.sessionId.toString());
    if (!session || session.state !== "CLOSED" || !canReviewAttendance(user.role, session.teacherId.toString(), user.id, session.termId.toString(), currentTerm.get(session.batchId.toString()) ?? null)) {
      return NextResponse.json({ error: "You can only regularize closed sessions you took in the current semester." }, { status: 403 });
    }
    if (record.status !== "ABSENT" && record.status !== "PRESENT_UNVERIFIED") return NextResponse.json({ error: "Only absent or awaiting-review students can be marked present. Refresh and try again." }, { status: 409 });
  }

  const now = new Date();
  const reason = `Regularized by teacher: ${parsed.data.reason}`;
  try {
    await withTransaction(async (database, transaction) => {
      const tx = collections(database);
      const updated = await tx.attendanceRecords.updateMany(
        { institutionId, _id: { $in: recordIds }, status: { $in: ["ABSENT", "PRESENT_UNVERIFIED"] } },
        { $set: { status: "PRESENT_MANUAL", reason, reviewedBy: actorId, reviewedAt: now, regularizedAt: now, regularizedBy: "TEACHER", updatedAt: now } },
        { session: transaction },
      );
      if (updated.modifiedCount !== recordIds.length) throw new RegularizeConflict();
      await tx.regularizationRequests.updateMany(
        { institutionId, recordId: { $in: recordIds }, status: "PENDING" },
        { $set: { status: "CLOSED", decidedBy: actorId, decidedAt: now, decisionNote: "Regularized by the teacher.", updatedAt: now } },
        { session: transaction },
      );
      await tx.auditEvents.insertMany(records.map((record) => ({
        institutionId, actorId, action: "ATTENDANCE_REGULARIZED_BY_TEACHER", resourceType: "attendanceRecord", resourceId: record._id,
        before: { status: record.status }, after: { status: "PRESENT_MANUAL", reason }, createdAt: now,
      })), { session: transaction });
      return true;
    });
  } catch (error) {
    if (error instanceof RegularizeConflict) return NextResponse.json({ error: "Some records changed while you were working. Refresh and try again." }, { status: 409 });
    throw error;
  }
  afterResponse(async () => notifyAttendanceReviews(await getDatabase(), institutionId, actorId, recordIds), "Review notifications failed");
  return NextResponse.json({ ok: true, regularized: recordIds.length });
}

export const POST = withApiGuard(regularize, { limit: 30 });
