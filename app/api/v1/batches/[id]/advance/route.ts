import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { withTransaction } from "@/lib/db/mongodb";
import { collections } from "@/lib/db/models";
import { withApiGuard } from "@/lib/security/api-guard";
import { finalizeExpiredSessions } from "@/lib/data/session-lifecycle";

const advanceSchema = z.object({ termId: z.string().refine(ObjectId.isValid) });

async function advanceBatch(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin" || !user.onboardingComplete || !user.activeInstitutionId) return NextResponse.json({ error: "An active college administrator is required." }, { status: 403 });
  const { id } = await params;
  const parsed = advanceSchema.safeParse(await request.json());
  if (!ObjectId.isValid(id) || !parsed.success) return NextResponse.json({ error: "Choose a valid batch and next semester." }, { status: 400 });
  const institutionId = new ObjectId(user.activeInstitutionId);
  const batchId = new ObjectId(id);
  const termId = new ObjectId(parsed.data.termId);
  await finalizeExpiredSessions({ institutionId });
  const result = await withTransaction(async (database, session) => {
    const data = collections(database);
    const batch = await data.batches.findOne({ _id: batchId, institutionId, status: "ACTIVE" }, { session });
    if (!batch) return { error: "Batch not found.", status: 404 };
    if (batch.activeTermId.equals(termId)) return { advanced: 0 };
    const current = await data.academicTerms.findOne({ _id: batch.activeTermId, institutionId, programId: batch.programId }, { session });
    const next = await data.academicTerms.findOne({ _id: termId, institutionId, programId: batch.programId, status: "ACTIVE" }, { session });
    const open = await data.attendanceSessions.findOne({ institutionId, batchId, state: "OPEN" }, { session });
    if (!current || !next || next.sequenceNumber !== current.sequenceNumber + 1) return { error: "A batch can advance only to its next active semester.", status: 409 };
    if (open) return { error: "Close this batch's open attendance sessions before advancing it.", status: 409 };
    const students = await data.memberships.find({ institutionId, role: "student", "studentProfile.batchId": batchId }, { session }).toArray();
    if (students.some((student) => !student.studentProfile?.termId.equals(batch.activeTermId))) return { error: "Some students have conflicting semester placement. Reconcile their profiles first.", status: 409 };
    if (students.length && await data.studentEnrollments.findOne({ institutionId, termId, userId: { $in: students.map((student) => student.userId) } }, { session })) return { error: "A student already has an enrollment in the target semester. Reconcile it before advancing.", status: 409 };
    const now = new Date();
    const changed = await data.batches.updateOne({ _id: batchId, institutionId, activeTermId: batch.activeTermId }, { $set: { activeTermId: termId, updatedAt: now } }, { session });
    if (!changed.modifiedCount) return { error: "The batch changed. Refresh before advancing it.", status: 409 };
    if (students.length) {
      await data.studentEnrollments.insertMany(students.map((student) => ({ institutionId, userId: student.userId, programId: batch.programId, batchId, termId, domainId: student.studentProfile!.domainId, classId: student.studentProfile!.classId, labGroupId: student.studentProfile!.labGroupId ?? null, status: student.status, createdAt: now, updatedAt: now })), { session });
      await data.memberships.updateMany({ institutionId, role: "student", "studentProfile.batchId": batchId, "studentProfile.termId": batch.activeTermId }, { $set: { "studentProfile.termId": termId, updatedAt: now } }, { session });
    }
    await data.auditEvents.insertOne({ institutionId, actorId: new ObjectId(user.id), action: "BATCH_SEMESTER_ADVANCED", resourceType: "batch", resourceId: batchId, before: { termId: batch.activeTermId }, after: { termId, students: students.length }, createdAt: now }, { session });
    return { advanced: students.length };
  });
  return "error" in result ? NextResponse.json({ error: result.error }, { status: result.status }) : NextResponse.json({ ok: true, ...result });
}

export const POST = withApiGuard(advanceBatch, { limit: 5, recentAdmin: true });