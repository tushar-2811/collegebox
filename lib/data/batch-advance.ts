import "server-only";

import { ObjectId, type ClientSession, type Db, type WithId } from "mongodb";
import { collections, type BatchDocument } from "@/lib/db/models";

// Moving a batch to its next semester, shared by the single "Advance" button and bulk advancement.

export type AdvanceCheck = { batchId: string; label: string; programName: string; current: string | null; next: { id: string; name: string } | null; students: number; invites: number; blocker: string | null };

async function nextTerm(database: Db, institutionId: ObjectId, batch: WithId<BatchDocument>, session?: ClientSession) {
  const data = collections(database);
  const current = await data.academicTerms.findOne({ _id: batch.activeTermId, institutionId, programId: batch.programId }, { session });
  const next = current ? await data.academicTerms.findOne({ institutionId, programId: batch.programId, sequenceNumber: current.sequenceNumber + 1, status: "ACTIVE" }, { session }) : null;
  return { current, next };
}

// Why a batch can't move on right now, or null when it can.
async function blockerFor(database: Db, institutionId: ObjectId, batch: WithId<BatchDocument>, targetTermId: ObjectId, session?: ClientSession) {
  const data = collections(database);
  if (await data.attendanceSessions.findOne({ institutionId, batchId: batch._id, state: "OPEN" }, { session, projection: { _id: 1 } })) return "Attendance is open for this batch. Close it first.";
  const students = await data.memberships.find({ institutionId, role: "student", "studentProfile.batchId": batch._id }, { session, projection: { userId: 1, "studentProfile.termId": 1 } }).toArray();
  if (students.some((student) => !student.studentProfile?.termId.equals(batch.activeTermId))) return "Some students have conflicting semester placement. Reconcile their profiles first.";
  if (students.length && await data.studentEnrollments.findOne({ institutionId, termId: targetTermId, userId: { $in: students.map((student) => student.userId) } }, { session, projection: { _id: 1 } })) return "A student already has an enrollment in the next semester. Reconcile it first.";
  return null;
}

export async function checkBatchAdvance(database: Db, institutionId: ObjectId, batch: WithId<BatchDocument>, programName: string): Promise<AdvanceCheck> {
  const data = collections(database);
  const { current, next } = await nextTerm(database, institutionId, batch);
  const [students, invites] = await Promise.all([
    data.memberships.countDocuments({ institutionId, role: "student", "studentProfile.batchId": batch._id }),
    data.staffInvites.countDocuments({ institutionId, status: "ACTIVE", "studentPlacement.batchId": batch._id, "studentPlacement.termId": batch.activeTermId }),
  ]);
  const blocker = !current ? "The current semester is missing from the catalog." : !next ? "This batch is in its final semester." : await blockerFor(database, institutionId, batch, next._id);
  return { batchId: batch._id.toString(), label: batch.label, programName, current: current?.name ?? null, next: next ? { id: next._id.toString(), name: next.name } : null, students, invites, blocker };
}

// Runs inside a transaction. `targetTermId`, when given, must be the next semester (the single-batch API passes it).
export async function advanceBatchInTransaction(database: Db, session: ClientSession, input: { institutionId: ObjectId; batchId: ObjectId; actorId: ObjectId; targetTermId?: ObjectId }): Promise<{ advanced: number; invitesMoved: number; termName: string } | { error: string; status: number }> {
  const { institutionId, batchId } = input;
  const data = collections(database);
  const batch = await data.batches.findOne({ _id: batchId, institutionId, status: "ACTIVE" }, { session });
  if (!batch) return { error: "Batch not found.", status: 404 };
  const { current, next } = await nextTerm(database, institutionId, batch, session);
  if (input.targetTermId && batch.activeTermId.equals(input.targetTermId)) return { advanced: 0, invitesMoved: 0, termName: current?.name ?? "" };
  if (!current || !next || (input.targetTermId && !next._id.equals(input.targetTermId))) return { error: "A batch can advance only to its next active semester.", status: 409 };
  const blocker = await blockerFor(database, institutionId, batch, next._id, session);
  if (blocker) return { error: blocker, status: 409 };
  const now = new Date();
  const changed = await data.batches.updateOne({ _id: batchId, institutionId, activeTermId: batch.activeTermId }, { $set: { activeTermId: next._id, updatedAt: now } }, { session });
  if (!changed.modifiedCount) return { error: "The batch changed. Refresh before advancing it.", status: 409 };
  const students = await data.memberships.find({ institutionId, role: "student", "studentProfile.batchId": batchId }, { session }).toArray();
  if (students.length) {
    await data.studentEnrollments.insertMany(students.map((student) => ({ institutionId, userId: student.userId, programId: batch.programId, batchId, termId: next._id, domainId: student.studentProfile!.domainId, classId: student.studentProfile!.classId, labGroupId: student.studentProfile!.labGroupId ?? null, status: student.status, createdAt: now, updatedAt: now })), { session });
    await data.memberships.updateMany({ institutionId, role: "student", "studentProfile.batchId": batchId, "studentProfile.termId": batch.activeTermId }, { $set: { "studentProfile.termId": next._id, updatedAt: now } }, { session });
  }
  // Unused student invitations would otherwise point at the old semester and stop working.
  const invites = await data.staffInvites.updateMany({ institutionId, status: "ACTIVE", "studentPlacement.batchId": batchId, "studentPlacement.termId": batch.activeTermId }, { $set: { "studentPlacement.termId": next._id, updatedAt: now } }, { session });
  await data.auditEvents.insertOne({ institutionId, actorId: input.actorId, action: "BATCH_SEMESTER_ADVANCED", resourceType: "batch", resourceId: batchId, before: { termId: batch.activeTermId }, after: { termId: next._id, students: students.length, invitesMoved: invites.modifiedCount }, createdAt: now }, { session });
  return { advanced: students.length, invitesMoved: invites.modifiedCount, termName: next.name };
}
