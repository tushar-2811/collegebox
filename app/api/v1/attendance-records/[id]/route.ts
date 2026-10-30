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

const updateSchema = z.object({ status: z.enum(["PRESENT_MANUAL", "ABSENT"]), reason: z.string().trim().min(2).max(200) });

async function reviewRecord(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  if (!user.activeInstitutionId || !user.onboardingComplete) return NextResponse.json({ error: "No active college membership" }, { status: 403 });
  if (!ObjectId.isValid((await params).id)) return NextResponse.json({ error: "Invalid record" }, { status: 400 });
  const parsed = updateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "A valid status and reason are required." }, { status: 400 });
  const database = await getDatabase();
  const data = collections(database);
  const institutionId = new ObjectId(user.activeInstitutionId);
  const recordId = new ObjectId((await params).id);
  const record = await data.attendanceRecords.findOne({ _id: recordId, institutionId });
  if (!record) return NextResponse.json({ error: "Record not found" }, { status: 404 });
  const session = await data.attendanceSessions.findOne({ _id: record.sessionId, institutionId });
  const allowed = session && session.state !== "CANCELLED" && canReviewAttendance(user.role, session.teacherId.toString(), user.id, session.termId.toString(), await currentTermId(data, institutionId, session.batchId));
  if (!allowed) return NextResponse.json({ error: "Not authorized" }, { status: 403 });
  const now = new Date();
  const changed = await withTransaction(async (transactionDatabase, transaction) => {
    const transactionData = collections(transactionDatabase);
    const updated = await transactionData.attendanceRecords.findOneAndUpdate(
      { _id: recordId, institutionId, updatedAt: record.updatedAt },
      // Marking present after the session closed is a teacher regularization and is tagged as such.
      parsed.data.status === "PRESENT_MANUAL" && session.state === "CLOSED"
        ? { $set: { status: parsed.data.status, reason: parsed.data.reason, reviewedBy: new ObjectId(user.id), reviewedAt: now, regularizedAt: now, regularizedBy: "TEACHER", updatedAt: now } }
        : { $set: { status: parsed.data.status, reason: parsed.data.reason, reviewedBy: new ObjectId(user.id), reviewedAt: now, updatedAt: now }, $unset: { regularizedAt: "", regularizedBy: "" } },
      { session: transaction, returnDocument: "after" },
    );
    if (!updated) return false;
    // A direct review supersedes any open regularization request for this record.
    await transactionData.regularizationRequests.updateMany(
      { institutionId, recordId, status: "PENDING" },
      { $set: { status: "CLOSED", decidedBy: new ObjectId(user.id), decidedAt: now, decisionNote: "Closed by a direct attendance review.", updatedAt: now } },
      { session: transaction },
    );
    await transactionData.auditEvents.insertOne(
      { institutionId, actorId: new ObjectId(user.id), action: "ATTENDANCE_RECORD_UPDATED", resourceType: "attendanceRecord", resourceId: recordId, before: { status: record.status, reason: record.reason ?? null }, after: parsed.data, createdAt: now },
      { session: transaction },
    );
    return true;
  });
  if (!changed) return NextResponse.json({ error: "This record changed. Refresh before reviewing it again." }, { status: 409 });
  // Tell the student when a teacher decides a check-in that was waiting for review, or changes attendance after class.
  if (record.status !== parsed.data.status && (record.status === "PRESENT_UNVERIFIED" || session.state === "CLOSED")) {
    afterResponse(async () => notifyAttendanceReviews(await getDatabase(), institutionId, new ObjectId(user.id), [recordId]), "Review notifications failed");
  }
  return NextResponse.json({ ok: true });
}

export const PATCH = withApiGuard(reviewRecord, { limit: 120, recentAdmin: true });
