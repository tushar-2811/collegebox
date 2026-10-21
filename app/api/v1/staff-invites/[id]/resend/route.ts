import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { getDatabase, withTransaction } from "@/lib/db/mongodb";
import { collections } from "@/lib/db/models";
import { createStaffInviteToken, hashStaffInviteToken } from "@/lib/auth/staff-invites";
import { cancelInviteEmails, emailConfigured, emailOrigin, invitationMessage, queueEmail } from "@/lib/email/outbox";
import { withApiGuard } from "@/lib/security/api-guard";

const inputSchema = z.object({ sendEmail: z.boolean().default(true), action: z.enum(["resend", "remind"]).default("resend") });

async function resend(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin" || !user.onboardingComplete || !user.activeInstitutionId) return NextResponse.json({ error: "An active college administrator is required." }, { status: 403 });
  const { id } = await params;
  const parsed = inputSchema.safeParse(await request.json());
  if (!ObjectId.isValid(id) || !parsed.success) return NextResponse.json({ error: "Invalid invitation action." }, { status: 400 });
  if (parsed.data.sendEmail && !emailConfigured()) return NextResponse.json({ error: "Email delivery is not configured." }, { status: 503 });
  const institutionId = new ObjectId(user.activeInstitutionId);
  const inviteId = new ObjectId(id);
  const database = await getDatabase();
  const data = collections(database);
  const institution = await data.institutions.findOne({ _id: institutionId, status: "ACTIVE", registrationStatus: "APPROVED" });
  if (!institution) return NextResponse.json({ error: "College access is paused." }, { status: 403 });
  const recent = await data.emailOutbox.findOne({ institutionId, inviteId, createdAt: { $gt: new Date(Date.now() - 60_000) } });
  if (recent) return NextResponse.json({ error: "Wait one minute before sending this invitation again." }, { status: 429 });
  const result = await withTransaction(async (transactionDatabase, session) => {
    const transactionData = collections(transactionDatabase);
    const invite = await transactionData.staffInvites.findOne({ _id: inviteId, institutionId }, { session });
    if (!invite || !invite.normalizedEmail) return { error: "An email-bound invitation is required.", status: 404 };
    const now = new Date();
    if (parsed.data.action === "remind") {
      if (invite.status !== "ACCEPTED" || !parsed.data.sendEmail) return { error: "Only accepted invitations can receive a profile reminder.", status: 409 };
      const membership = await transactionData.memberships.findOne({ institutionId, userId: invite.acceptedByUserId, status: "APPROVED" }, { session });
      if (!membership || membership.studentProfile || membership.staffProfile) return { error: "Onboarding is complete or access is paused.", status: 409 };
      const link = `${emailOrigin()}/sign-in`;
      const emailId = await queueEmail(transactionDatabase, session, { institutionId, recipient: invite.normalizedEmail, kind: "MEMBERSHIP_UPDATE", message: { subject: "Complete your CollegeBox profile", text: `Complete your profile for ${institution.name}: ${link}`, html: `<p>Complete your college profile: <a href="${link}">Sign in to CollegeBox</a>.</p>` } });
      return { emailQueued: Boolean(emailId) };
    }
    if (invite.status !== "ACTIVE") return { error: "Accepted or revoked invitations cannot be reactivated.", status: 409 };
    const token = createStaffInviteToken();
    const version = (invite.deliveryVersion ?? 0) + 1;
    const changed = await transactionData.staffInvites.updateOne({ _id: inviteId, institutionId, status: "ACTIVE", tokenHash: invite.tokenHash }, { $set: { tokenHash: hashStaffInviteToken(token), deliveryVersion: version, expiresAt: new Date(now.getTime() + 7 * 24 * 60 * 60_000), updatedAt: now } }, { session });
    if (!changed.modifiedCount) return { error: "Invitation changed. Refresh before retrying.", status: 409 };
    await cancelInviteEmails(transactionDatabase, session, institutionId, inviteId);
    const inviteUrl = `${emailOrigin()}/invite/${token}`;
    const emailId = parsed.data.sendEmail ? await queueEmail(transactionDatabase, session, { institutionId, recipient: invite.normalizedEmail, kind: "INVITATION", inviteId, inviteVersion: version, message: invitationMessage(institution.name, invite.role, inviteUrl) }) : null;
    await transactionData.auditEvents.insertOne({ institutionId, actorId: new ObjectId(user.id), action: "COLLEGE_INVITE_RESENT", resourceType: "staffInvite", resourceId: inviteId, after: { deliveryVersion: version, emailQueued: Boolean(emailId) }, createdAt: now }, { session });
    return { inviteUrl, emailQueued: Boolean(emailId) };
  });
  return "error" in result ? NextResponse.json({ error: result.error }, { status: result.status }) : NextResponse.json(result);
}

export const POST = withApiGuard(resend, { limit: 5, recentAdmin: true });