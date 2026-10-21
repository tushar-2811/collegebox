import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getCurrentUser } from "@/lib/auth/session";
import { getDatabase, withTransaction } from "@/lib/db/mongodb";
import { collections } from "@/lib/db/models";
import { withApiGuard } from "@/lib/security/api-guard";
import { cancelInviteEmails } from "@/lib/email/outbox";

async function revokeInvite(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin" || !user.onboardingComplete || !user.activeInstitutionId) {
    return NextResponse.json({ error: "Only an active college administrator can revoke invitations." }, { status: 403 });
  }
  const { id } = await params;
  if (!ObjectId.isValid(id)) return NextResponse.json({ error: "Invalid invitation." }, { status: 400 });

  const database = await getDatabase();
  const institutionId = new ObjectId(user.activeInstitutionId);
  const inviteId = new ObjectId(id);
  const actorId = new ObjectId(user.id);
  const now = new Date();
  const invite = await collections(database).staffInvites.findOne({ _id: inviteId, institutionId, status: "ACTIVE" });
  if (!invite) return NextResponse.json({ error: "The active invitation was not found." }, { status: 404 });

  await withTransaction(async (transactionDatabase, session) => {
    const data = collections(transactionDatabase);
    await cancelInviteEmails(transactionDatabase, session, institutionId, inviteId);
    await data.staffInvites.updateOne(
      { _id: inviteId, institutionId, status: "ACTIVE" },
      { $set: { status: "REVOKED", updatedAt: now } },
      { session },
    );
    await data.auditEvents.insertOne(
      { institutionId, actorId, action: "STAFF_INVITE_REVOKED", resourceType: "staffInvite", resourceId: inviteId, createdAt: now },
      { session },
    );
    return true;
  });
  return NextResponse.json({ ok: true });
}

export const DELETE = withApiGuard(revokeInvite, { limit: 20, recentAdmin: true });
