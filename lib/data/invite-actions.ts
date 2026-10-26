import "server-only";

import { ObjectId, type ClientSession, type Db, type WithId } from "mongodb";
import { collections, type StaffInviteDocument } from "@/lib/db/models";
import { createStaffInviteToken, hashStaffInviteToken } from "@/lib/auth/staff-invites";
import { cancelInviteEmails, emailOrigin, invitationMessage, queueEmail } from "@/lib/email/outbox";

// Resend, remind and revoke for one invitation, shared by the per-row actions and the bulk action on Admin → People.
// Each returns { error } when the invitation is not in a state that allows the action.

type Context = { database: Db; session: ClientSession; institutionId: ObjectId; collegeName: string; actorId: ObjectId; now: Date };
export type InviteActionResult = { inviteUrl?: string; expiresAt?: string; emailQueued: boolean } | { error: string; status: number };

export const INVITE_LIFETIME_MS = 7 * 24 * 60 * 60_000;

// Issues a fresh link (the old one stops working) and a new seven-day expiry; emails it when asked.
export async function renewInvite(context: Context, invite: WithId<StaffInviteDocument>, sendEmail: boolean): Promise<InviteActionResult> {
  const { database, session, institutionId, now } = context;
  if (invite.status !== "ACTIVE") return { error: "Accepted or revoked invitations cannot be reactivated.", status: 409 };
  if (!invite.normalizedEmail) return { error: "An email-bound invitation is required.", status: 404 };
  const data = collections(database);
  const token = createStaffInviteToken();
  const version = (invite.deliveryVersion ?? 0) + 1;
  const expiresAt = new Date(now.getTime() + INVITE_LIFETIME_MS);
  const changed = await data.staffInvites.updateOne({ _id: invite._id, institutionId, status: "ACTIVE", tokenHash: invite.tokenHash }, { $set: { tokenHash: hashStaffInviteToken(token), deliveryVersion: version, expiresAt, updatedAt: now } }, { session });
  if (!changed.modifiedCount) return { error: "Invitation changed. Refresh before retrying.", status: 409 };
  await cancelInviteEmails(database, session, institutionId, invite._id);
  const inviteUrl = `${emailOrigin()}/invite/${token}`;
  const emailId = sendEmail ? await queueEmail(database, session, { institutionId, recipient: invite.normalizedEmail, kind: "INVITATION", inviteId: invite._id, inviteVersion: version, message: invitationMessage(context.collegeName, invite.role, inviteUrl) }) : null;
  await data.auditEvents.insertOne({ institutionId, actorId: context.actorId, action: "COLLEGE_INVITE_RESENT", resourceType: "staffInvite", resourceId: invite._id, after: { deliveryVersion: version, emailQueued: Boolean(emailId) }, createdAt: now }, { session });
  return { inviteUrl, expiresAt: expiresAt.toISOString(), emailQueued: Boolean(emailId) };
}

// Emails someone who accepted but has not finished their profile.
export async function remindInvite(context: Context, invite: WithId<StaffInviteDocument>): Promise<InviteActionResult> {
  const { database, session, institutionId } = context;
  if (invite.status !== "ACCEPTED" || !invite.normalizedEmail) return { error: "Only accepted invitations can receive a profile reminder.", status: 409 };
  const membership = await collections(database).memberships.findOne({ institutionId, userId: invite.acceptedByUserId, status: "APPROVED" }, { session });
  if (!membership || membership.studentProfile || membership.staffProfile) return { error: "Onboarding is complete or access is paused.", status: 409 };
  const link = `${emailOrigin()}/sign-in`;
  const emailId = await queueEmail(database, session, { institutionId, recipient: invite.normalizedEmail, kind: "MEMBERSHIP_UPDATE", message: { subject: "Complete your CollegeBox profile", text: `Complete your profile for ${context.collegeName}: ${link}`, html: `<p>Complete your college profile: <a href="${link}">Sign in to CollegeBox</a>.</p>` } });
  return { emailQueued: Boolean(emailId) };
}

export async function revokeInviteRecord(context: Context, invite: WithId<StaffInviteDocument>): Promise<InviteActionResult> {
  const { database, session, institutionId, now } = context;
  if (invite.status !== "ACTIVE") return { error: "The active invitation was not found.", status: 404 };
  const data = collections(database);
  await cancelInviteEmails(database, session, institutionId, invite._id);
  const changed = await data.staffInvites.updateOne({ _id: invite._id, institutionId, status: "ACTIVE" }, { $set: { status: "REVOKED", updatedAt: now } }, { session });
  if (!changed.modifiedCount) return { error: "Invitation changed. Refresh before retrying.", status: 409 };
  await data.auditEvents.insertOne({ institutionId, actorId: context.actorId, action: "STAFF_INVITE_REVOKED", resourceType: "staffInvite", resourceId: invite._id, createdAt: now }, { session });
  return { emailQueued: false };
}
