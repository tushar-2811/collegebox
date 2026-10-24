import "server-only";

import type { ClientSession, Db, ObjectId } from "mongodb";
import { collections } from "@/lib/db/models";
import { regularizedReason } from "@/lib/domain/regularization";

export class DecisionConflict extends Error {}

// Approves or rejects one pending regularization request inside the caller's transaction.
// Approving marks the record present (only if it is still absent) and tags it as regularized by request.
export async function applyRegularizationDecision(database: Db, transaction: ClientSession, input: { institutionId: ObjectId; teacherId: ObjectId; requestId: ObjectId; approve: boolean; note: string | null; now: Date }) {
  const { institutionId, teacherId, requestId, approve, note, now } = input;
  const data = collections(database);
  const decided = await data.regularizationRequests.findOneAndUpdate(
    { _id: requestId, institutionId, teacherId, status: "PENDING" },
    { $set: { status: approve ? "APPROVED" : "REJECTED", decidedBy: teacherId, decidedAt: now, decisionNote: note, updatedAt: now } },
    { session: transaction, returnDocument: "after" },
  );
  if (!decided) throw new DecisionConflict("This request has already been reviewed.");
  if (approve) {
    const record = await data.attendanceRecords.findOneAndUpdate(
      { _id: decided.recordId, institutionId, studentId: decided.studentId, status: "ABSENT" },
      { $set: { status: "PRESENT_MANUAL", reason: regularizedReason(decided.reason), reviewedBy: teacherId, reviewedAt: now, regularizedAt: now, regularizedBy: "STUDENT_REQUEST", updatedAt: now } },
      { session: transaction, returnDocument: "after" },
    );
    if (!record) throw new DecisionConflict("An attendance record changed after the request was raised. Refresh and review it again.");
    await data.auditEvents.insertOne(
      { institutionId, actorId: teacherId, action: "ATTENDANCE_RECORD_UPDATED", resourceType: "attendanceRecord", resourceId: decided.recordId, before: { status: "ABSENT" }, after: { status: "PRESENT_MANUAL", regularizationRequestId: requestId }, createdAt: now },
      { session: transaction },
    );
  }
  await data.auditEvents.insertOne(
    { institutionId, actorId: teacherId, action: approve ? "REGULARIZATION_APPROVED" : "REGULARIZATION_REJECTED", resourceType: "regularizationRequest", resourceId: requestId, before: { status: "PENDING" }, after: { status: approve ? "APPROVED" : "REJECTED", note, groupId: decided.groupId ?? null }, createdAt: now },
    { session: transaction },
  );
}

export async function requireActiveTeacher(database: Db, transaction: ClientSession, institutionId: ObjectId, teacherId: ObjectId) {
  const teacher = await collections(database).memberships.findOne({ institutionId, userId: teacherId, role: "teacher", status: "APPROVED" }, { session: transaction });
  if (!teacher) throw new DecisionConflict("Your teacher access is no longer active.");
}
