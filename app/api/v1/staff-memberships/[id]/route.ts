import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { getDatabase, withTransaction } from "@/lib/db/mongodb";
import { collections } from "@/lib/db/models";
import { membershipTransition } from "@/lib/domain/access-policy";
import { withApiGuard } from "@/lib/security/api-guard";

const actionSchema = z.object({ action: z.enum(["approve", "reject", "deactivate", "reactivate"]) });

async function updateMembership(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin" || !user.onboardingComplete || !user.activeInstitutionId) {
    return NextResponse.json({ error: "Only an active college administrator can manage staff access." }, { status: 403 });
  }
  const { id } = await params;
  if (!ObjectId.isValid(id)) return NextResponse.json({ error: "Invalid staff membership." }, { status: 400 });
  const parsed = actionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Unsupported staff action." }, { status: 400 });

  const database = await getDatabase();
  const institutionId = new ObjectId(user.activeInstitutionId);
  const membershipId = new ObjectId(id);
  const actorId = new ObjectId(user.id);
  const membership = await collections(database).memberships.findOne({ _id: membershipId, institutionId, role: { $in: ["teacher", "student"] } });
  if (!membership) return NextResponse.json({ error: "Membership not found." }, { status: 404 });
  if (membership.role === "student" && !membership.studentProfile) return NextResponse.json({ error: "Student academic placement is missing." }, { status: 409 });
  const nextStatus = membershipTransition(membership.status, parsed.data.action);
  if (!nextStatus) return NextResponse.json({ error: "That action is not valid for the current membership state." }, { status: 409 });
  const expectedStatus = membership.status;
  const now = new Date();

  const changed = await withTransaction(async (transactionDatabase, session) => {
    const data = collections(transactionDatabase);
    if (membership.role === "student" && nextStatus === "APPROVED") {
      const profile = membership.studentProfile;
      if (!profile || !await data.batches.findOne({ _id: profile.batchId, institutionId, programId: profile.programId, activeTermId: profile.termId, status: "ACTIVE" }, { session })) return false;
    }
    const updated = await data.memberships.findOneAndUpdate(
      { _id: membershipId, institutionId, role: membership.role, status: expectedStatus },
      { $set: { status: nextStatus, updatedAt: now } },
      { session, returnDocument: "after" },
    );
    if (!updated) return false;
    if (membership.role === "student") await data.studentEnrollments.updateMany(
      { institutionId, userId: membership.userId, termId: membership.studentProfile!.termId },
      { $set: { status: nextStatus, updatedAt: now } }, { session },
    );
    if (nextStatus === "DEACTIVATED") {
      await data.users.updateOne(
        { _id: membership.userId, activeInstitutionId: institutionId },
        { $set: { activeInstitutionId: null, updatedAt: now } },
        { session },
      );
    }
    await data.auditEvents.insertOne(
      { institutionId, actorId, action: `${membership.role.toUpperCase()}_${nextStatus}`, resourceType: "membership", resourceId: membershipId, before: { status: membership.status }, after: { status: nextStatus }, createdAt: now },
      { session },
    );
    return true;
  });
  return changed ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Membership changed or its semester is no longer current. Refresh and review the academic placement." }, { status: 409 });
}

export const PATCH = withApiGuard(updateMembership, { limit: 30, recentAdmin: true });
