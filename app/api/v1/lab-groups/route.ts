import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { getDatabase, withTransaction } from "@/lib/db/mongodb";
import { collections, type LabGroup } from "@/lib/db/models";
import { autoSplitByRoll } from "@/lib/domain/lab-groups";
import { withApiGuard } from "@/lib/security/api-guard";

const objectId = z.string().refine(ObjectId.isValid);
const classKey = { programId: objectId, batchId: objectId, classId: objectId };
const inputSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("saveGroups"), ...classKey, groups: z.array(z.object({ id: objectId.optional(), name: z.string().trim().min(1).max(40), code: z.string().trim().min(1).max(20) })).max(12) }),
  z.object({ action: z.literal("assign"), ...classKey, assignments: z.array(z.object({ userId: objectId, labGroupId: objectId.nullable() })).min(1).max(500) }),
  z.object({ action: z.literal("autoSplit"), ...classKey }),
]);

class LabGroupError extends Error {
  constructor(message: string, readonly status = 409) { super(message); }
}

async function manageLabGroups(request: Request) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin" || !user.onboardingComplete || !user.activeInstitutionId) return NextResponse.json({ error: "An active college administrator is required." }, { status: 403 });
  const parsed = inputSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Check the lab group details." }, { status: 400 });
  const input = parsed.data;
  const institutionId = new ObjectId(user.activeInstitutionId);
  const actorId = new ObjectId(user.id);
  const programId = new ObjectId(input.programId);
  const batchId = new ObjectId(input.batchId);
  const classId = new ObjectId(input.classId);
  const data = collections(await getDatabase());
  const [program, batch] = await Promise.all([
    data.programs.findOne({ _id: programId, institutionId, status: "ACTIVE", "domains.classes._id": classId }),
    data.batches.findOne({ _id: batchId, institutionId, programId, status: "ACTIVE" }),
  ]);
  const classOption = program?.domains.flatMap((domain) => domain.classes).find((candidate) => candidate._id.equals(classId));
  if (!program || !batch || !classOption) return NextResponse.json({ error: "Choose an active class from your catalog." }, { status: 404 });
  const termId = batch.activeTermId;
  const now = new Date();

  try {
    const result = await withTransaction(async (database, session) => {
      const tx = collections(database);
      if (input.action === "saveGroups") {
        const codes = input.groups.map((group) => group.code.toUpperCase());
        if (new Set(codes).size !== codes.length) throw new LabGroupError("Lab group codes must be unique within a class.", 400);
        const existing = classOption.labGroups ?? [];
        const groups: LabGroup[] = input.groups.map((group) => ({ _id: group.id && existing.some((candidate) => candidate._id.equals(new ObjectId(group.id))) ? new ObjectId(group.id) : new ObjectId(), name: group.name, code: group.code.toUpperCase() }));
        // A group still assigned to students or used by a session cannot be removed, or history would lose its name.
        const removed = existing.filter((group) => !groups.some((candidate) => candidate._id.equals(group._id)));
        for (const group of removed) {
          if (await tx.studentEnrollments.findOne({ institutionId, classId, labGroupId: group._id }, { session }) || await tx.attendanceSessions.findOne({ institutionId, classId, labGroupId: group._id }, { session })) {
            throw new LabGroupError(`${group.name} is assigned to students or used by past labs and can't be removed. Rename it instead.`);
          }
        }
        await tx.programs.updateOne(
          { _id: programId, institutionId },
          { $set: { "domains.$[].classes.$[target].labGroups": groups, updatedAt: now } },
          { arrayFilters: [{ "target._id": classId }], session },
        );
        await tx.auditEvents.insertOne({ institutionId, actorId, action: "LAB_GROUPS_UPDATED", resourceType: "class", resourceId: classId, before: { groups: existing.map((group) => group.code) }, after: { groups: groups.map((group) => group.code) }, createdAt: now }, { session });
        return { groups: groups.length };
      }

      const groupIds = new Set((classOption.labGroups ?? []).map((group) => group._id.toString()));
      if (!groupIds.size) throw new LabGroupError("Add lab groups to this class first.");
      const enrollments = await tx.studentEnrollments.find({ institutionId, batchId, termId, classId, status: "APPROVED" }, { session }).toArray();
      let assignments: { userId: ObjectId; labGroupId: ObjectId | null }[];
      if (input.action === "autoSplit") {
        const memberships = await tx.memberships.find({ institutionId, role: "student", userId: { $in: enrollments.map((enrollment) => enrollment.userId) } }, { session, projection: { userId: 1, studentProfile: 1 } }).toArray();
        const students = memberships.map((membership) => ({ userId: membership.userId, rollNumber: membership.studentProfile?.rollNumber ?? "" }));
        const split = autoSplitByRoll(students, (classOption.labGroups ?? []).map((group) => group._id.toString()));
        assignments = students.map((student) => ({ userId: student.userId, labGroupId: new ObjectId(split.get(student)!) }));
      } else {
        const enrolled = new Set(enrollments.map((enrollment) => enrollment.userId.toString()));
        if (input.assignments.some((assignment) => !enrolled.has(assignment.userId))) throw new LabGroupError("Some students are not enrolled in this class this semester. Refresh and try again.");
        if (input.assignments.some((assignment) => assignment.labGroupId && !groupIds.has(assignment.labGroupId))) throw new LabGroupError("Choose lab groups that belong to this class.", 400);
        assignments = input.assignments.map((assignment) => ({ userId: new ObjectId(assignment.userId), labGroupId: assignment.labGroupId ? new ObjectId(assignment.labGroupId) : null }));
      }
      for (const assignment of assignments) {
        await tx.studentEnrollments.updateOne({ institutionId, userId: assignment.userId, termId, classId }, { $set: { labGroupId: assignment.labGroupId, updatedAt: now } }, { session });
        await tx.memberships.updateOne({ institutionId, userId: assignment.userId, role: "student", "studentProfile.termId": termId, "studentProfile.classId": classId }, { $set: { "studentProfile.labGroupId": assignment.labGroupId, updatedAt: now } }, { session });
      }
      await tx.auditEvents.insertOne({ institutionId, actorId, action: "LAB_GROUP_ASSIGNED", resourceType: "class", resourceId: classId, after: { termId, mode: input.action, students: assignments.length }, createdAt: now }, { session });
      return { assigned: assignments.length };
    });
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    if (error instanceof LabGroupError) return NextResponse.json({ error: error.message }, { status: error.status });
    throw error;
  }
}

export const POST = withApiGuard(manageLabGroups, { limit: 30, recentAdmin: true });
