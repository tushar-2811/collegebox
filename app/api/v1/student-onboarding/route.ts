import { ObjectId } from "mongodb";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { withTransaction } from "@/lib/db/mongodb";
import { collections } from "@/lib/db/models";
import { StaffInviteError, validateStudentPlacement } from "@/lib/auth/staff-invites";
import { withApiGuard } from "@/lib/security/api-guard";

const inputSchema = z.object({ dateOfBirth: z.iso.date().refine((date) => new Date(date) <= new Date(), "Choose a valid birth date."), gender: z.enum(["male", "female", "non-binary", "self-described", "prefer-not"]).optional() }).strict();

async function completeInvitedStudent(request: Request) {
  const user = await getCurrentUser();
  if (!user || user.role !== "student" || !user.activeInstitutionId || !user.studentInviteId) return NextResponse.json({ error: "An accepted student invitation is required." }, { status: 403 });
  if (user.onboardingComplete) return NextResponse.json({ ok: true, redirectTo: "/student" });
  const parsed = inputSchema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Enter valid personal details." }, { status: 400 });
  const institutionId = new ObjectId(user.activeInstitutionId);
  const userId = new ObjectId(user.id);
  try {
    const complete = await withTransaction(async (database, session) => {
      const data = collections(database);
      const invite = await data.staffInvites.findOne({ _id: new ObjectId(user.studentInviteId!), institutionId, role: "student", status: "ACCEPTED", acceptedByUserId: userId, normalizedEmail: user.email.toLowerCase() }, { session });
      if (!invite?.studentPlacement) return false;
      await validateStudentPlacement(database, institutionId, invite.studentPlacement, session);
      const now = new Date();
      const claimed = await data.memberships.findOneAndUpdate({ institutionId, userId, role: "student", status: "APPROVED", studentInviteId: invite._id, studentProfile: { $exists: false } }, { $set: { studentProfile: { ...invite.studentPlacement, dateOfBirth: new Date(`${parsed.data.dateOfBirth}T00:00:00Z`), gender: parsed.data.gender ?? null }, updatedAt: now } }, { session, returnDocument: "after" });
      if (!claimed) return false;
      const placement = invite.studentPlacement;
      await data.studentEnrollments.updateOne({ institutionId, userId, termId: placement.termId }, { $set: { programId: placement.programId, batchId: placement.batchId, domainId: placement.domainId, classId: placement.classId, labGroupId: placement.labGroupId ?? null, status: "APPROVED", updatedAt: now }, $setOnInsert: { createdAt: now } }, { upsert: true, session });
      await data.users.updateOne({ _id: userId, status: "ACTIVE" }, { $set: { displayName: invite.studentPlacement.fullName, activeInstitutionId: institutionId, updatedAt: now } }, { session });
      await data.auditEvents.insertOne({ institutionId, actorId: userId, action: "INVITED_STUDENT_ONBOARDING_COMPLETED", resourceType: "membership", resourceId: claimed._id, after: { inviteId: invite._id, termId: invite.studentPlacement.termId }, createdAt: now }, { session });
      return true;
    });
    return complete ? NextResponse.json({ ok: true, redirectTo: "/student" }) : NextResponse.json({ error: "This profile changed or its invitation is unavailable. Refresh and contact your college." }, { status: 409 });
  } catch (error) { if (error instanceof StaffInviteError) return NextResponse.json({ error: error.message }, { status: error.status }); throw error; }
}

export const POST = withApiGuard(completeInvitedStudent, { limit: 10 });