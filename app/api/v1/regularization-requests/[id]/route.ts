import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { getDatabase, withTransaction } from "@/lib/db/mongodb";
import { collections } from "@/lib/db/models";
import { regularizedReason } from "@/lib/domain/regularization";
import { withApiGuard } from "@/lib/security/api-guard";

const decisionSchema = z.discriminatedUnion("decision", [
  z.object({ decision: z.literal("approve"), note: z.string().trim().max(200).optional() }),
  z.object({ decision: z.literal("reject"), note: z.string().trim().min(2, "Give the student a reason for rejecting.").max(200) }),
]);

class DecisionConflict extends Error {}

async function decideRegularization(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  if (user.role !== "teacher" || !user.onboardingComplete || !user.activeInstitutionId) return NextResponse.json({ error: "Only the session's teacher can review this request." }, { status: 403 });
  const { id } = await params;
  if (!ObjectId.isValid(id)) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const parsed = decisionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Choose approve or reject." }, { status: 400 });

  const institutionId = new ObjectId(user.activeInstitutionId);
  const teacherId = new ObjectId(user.id);
  const requestId = new ObjectId(id);
  const data = collections(await getDatabase());
  const pending = await data.regularizationRequests.findOne({ _id: requestId, institutionId });
  if (!pending) return NextResponse.json({ error: "Request not found." }, { status: 404 });
  if (!pending.teacherId.equals(teacherId)) return NextResponse.json({ error: "Only the session's teacher can review this request." }, { status: 403 });
  if (pending.status !== "PENDING") return NextResponse.json({ error: "This request has already been reviewed." }, { status: 409 });

  const now = new Date();
  const approve = parsed.data.decision === "approve";
  const note = parsed.data.note || null;
  try {
    await withTransaction(async (transactionDatabase, transaction) => {
      const transactionData = collections(transactionDatabase);
      const teacher = await transactionData.memberships.findOne({ institutionId, userId: teacherId, role: "teacher", status: "APPROVED" }, { session: transaction });
      if (!teacher) throw new DecisionConflict("Your teacher access is no longer active.");
      const decided = await transactionData.regularizationRequests.findOneAndUpdate(
        { _id: requestId, institutionId, teacherId, status: "PENDING" },
        { $set: { status: approve ? "APPROVED" : "REJECTED", decidedBy: teacherId, decidedAt: now, decisionNote: note, updatedAt: now } },
        { session: transaction, returnDocument: "after" },
      );
      if (!decided) throw new DecisionConflict("This request has already been reviewed.");
      if (approve) {
        const record = await transactionData.attendanceRecords.findOneAndUpdate(
          { _id: pending.recordId, institutionId, studentId: pending.studentId, status: "ABSENT" },
          { $set: { status: "PRESENT_MANUAL", reason: regularizedReason(pending.reason), reviewedBy: teacherId, reviewedAt: now, regularizedAt: now, regularizedBy: "STUDENT_REQUEST", updatedAt: now } },
          { session: transaction, returnDocument: "after" },
        );
        if (!record) throw new DecisionConflict("This attendance record changed after the request was raised. Refresh and review it again.");
        await transactionData.auditEvents.insertOne(
          { institutionId, actorId: teacherId, action: "ATTENDANCE_RECORD_UPDATED", resourceType: "attendanceRecord", resourceId: pending.recordId, before: { status: "ABSENT" }, after: { status: "PRESENT_MANUAL", regularizationRequestId: requestId }, createdAt: now },
          { session: transaction },
        );
      }
      await transactionData.auditEvents.insertOne(
        { institutionId, actorId: teacherId, action: approve ? "REGULARIZATION_APPROVED" : "REGULARIZATION_REJECTED", resourceType: "regularizationRequest", resourceId: requestId, before: { status: "PENDING" }, after: { status: approve ? "APPROVED" : "REJECTED", note }, createdAt: now },
        { session: transaction },
      );
      return true;
    });
  } catch (error) {
    if (error instanceof DecisionConflict) return NextResponse.json({ error: error.message }, { status: 409 });
    throw error;
  }
  return NextResponse.json({ ok: true, status: approve ? "APPROVED" : "REJECTED" });
}

export const PATCH = withApiGuard(decideRegularization, { limit: 120 });
