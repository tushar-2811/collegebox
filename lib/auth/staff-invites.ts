import "server-only";

import { createHash, randomBytes } from "node:crypto";
import { ObjectId, type ClientSession, type Db } from "mongodb";
import { withTransaction } from "@/lib/db/mongodb";
import { collections, type StaffPlacement, type StudentPlacement } from "@/lib/db/models";
import type { UserRole } from "@/lib/domain/types";
import { emailOrigin, invitationMessage, queueEmail } from "@/lib/email/outbox";

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export class StaffInviteError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
    this.name = "StaffInviteError";
  }
}

export function createStaffInviteToken() {
  return randomBytes(32).toString("base64url");
}

export function hashStaffInviteToken(token: string) {
  if (!TOKEN_PATTERN.test(token)) throw new StaffInviteError("This invitation link is invalid.", 404);
  return createHash("sha256").update(token).digest("hex");
}

export async function getActiveStaffInvite(database: Db, token: string) {
  const tokenHash = hashStaffInviteToken(token);
  return collections(database).staffInvites.findOne({ tokenHash, status: "ACTIVE", expiresAt: { $gt: new Date() } });
}

// Any invitation for a link, whatever its state (for counting why a link didn't work). Null for a malformed link.
export async function findInviteByToken(database: Db, token: string) {
  if (!TOKEN_PATTERN.test(token)) return null;
  return collections(database).staffInvites.findOne({ tokenHash: hashStaffInviteToken(token) }, { projection: { institutionId: 1, role: 1, status: 1, expiresAt: 1, openedAt: 1 } });
}

export async function validateStudentPlacement(database: Db, institutionId: ObjectId, placement: StudentPlacement, session?: ClientSession) {
  const data = collections(database);
  const program = await data.programs.findOne({ _id: placement.programId, institutionId, status: "ACTIVE" }, { session });
  const domain = program?.domains.find((candidate) => candidate._id.equals(placement.domainId));
  const classOption = domain?.classes.find((candidate) => candidate._id.equals(placement.classId));
  const batch = await data.batches.findOne({ _id: placement.batchId, institutionId, programId: placement.programId, activeTermId: placement.termId, status: "ACTIVE" }, { session });
  const term = await data.academicTerms.findOne({ _id: placement.termId, institutionId, programId: placement.programId, status: "ACTIVE" }, { session });
  if (!program || !classOption || !batch || !term) throw new StaffInviteError("The invitation's academic placement is no longer active. Ask your college to create a new invitation.", 409);
  return { program, domain: domain!, classOption, batch, term };
}

export async function issueCollegeInvite(database: Db, session: ClientSession, input: { institutionId: ObjectId; collegeName: string; email: string; role: UserRole; actorId: ObjectId; studentPlacement?: StudentPlacement; staffPlacement?: StaffPlacement; sendEmail?: boolean; appOrigin?: string }) {
  const token = createStaffInviteToken();
  const inviteId = new ObjectId();
  const now = new Date();
  const recipient = input.email.trim().toLowerCase();
  const inviteUrl = `${input.appOrigin ?? emailOrigin()}/invite/${token}`;
  await collections(database).staffInvites.insertOne({ _id: inviteId, institutionId: input.institutionId, normalizedEmail: recipient, tokenHash: hashStaffInviteToken(token), role: input.role, deliveryVersion: 1, status: "ACTIVE", createdByUserId: input.actorId, ...(input.studentPlacement ? { studentPlacement: input.studentPlacement } : {}), ...(input.staffPlacement ? { staffPlacement: input.staffPlacement } : {}), expiresAt: new Date(now.getTime() + 7 * 24 * 60 * 60_000), createdAt: now, updatedAt: now }, { session });
  const emailId = input.sendEmail === false ? null : await queueEmail(database, session, { institutionId: input.institutionId, recipient, kind: "INVITATION", inviteId, inviteVersion: 1, message: invitationMessage(input.collegeName, input.role, inviteUrl) });
  await collections(database).auditEvents.insertOne({ institutionId: input.institutionId, actorId: input.actorId, action: "COLLEGE_INVITE_CREATED", resourceType: "staffInvite", resourceId: inviteId, after: { role: input.role, emailQueued: Boolean(emailId) }, createdAt: now }, { session });
  return { id: inviteId.toString(), inviteUrl, emailQueued: Boolean(emailId), expiresAt: new Date(now.getTime() + 7 * 24 * 60 * 60_000).toISOString() };
}

export async function acceptStaffInvite({
  database,
  token,
  userId,
  email,
  inviteId,
}: {
  database: Db;
  token?: string;
  inviteId?: ObjectId;
  userId: ObjectId;
  email: string;
}) {
  if (!token && !inviteId) throw new StaffInviteError("An invitation is required.", 400);
  const tokenHash = token ? hashStaffInviteToken(token) : null;
  const now = new Date();
  const data = collections(database);
  const invite = await data.staffInvites.findOne({ ...(tokenHash ? { tokenHash } : { _id: inviteId, normalizedEmail: email.trim().toLowerCase() }), status: "ACTIVE", expiresAt: { $gt: now } });
  if (!invite) throw new StaffInviteError("This invitation has expired or has already been used.", 410);

  const normalizedEmail = email.trim().toLowerCase();
  if (invite.normalizedEmail && invite.normalizedEmail !== normalizedEmail) {
    throw new StaffInviteError(`Use the invited Google account: ${invite.normalizedEmail}.`, 403);
  }

  const institution = await data.institutions.findOne({
    _id: invite.institutionId,
    registrationStatus: "APPROVED",
    status: "ACTIVE",
  });
  if (!institution) throw new StaffInviteError("The college for this invitation is not active.", 409);

  await withTransaction(async (transactionDatabase, session) => {
    const transactionData = collections(transactionDatabase);
    const current = await transactionData.memberships.findOne({ institutionId: invite.institutionId, userId }, { session });
    if (current && (current.status === "DEACTIVATED" || current.status === "REJECTED" || current.role !== invite.role)) throw new StaffInviteError("This invitation cannot change or restore an existing membership. Ask your college administrator.", 409);
    if (current?.status === "APPROVED" && (current.studentProfile || current.staffProfile)) throw new StaffInviteError("This account is already an active college member.", 409);
    if (invite.role === "student") {
      if (!invite.studentPlacement) throw new StaffInviteError("Student placement is missing.", 409);
      await validateStudentPlacement(transactionDatabase, invite.institutionId, invite.studentPlacement, session);
      if (current?.studentProfile && ["programId", "batchId", "termId", "domainId", "classId"].some((key) => !current.studentProfile![key as "programId"].equals(invite.studentPlacement![key as "programId"]))) throw new StaffInviteError("The existing student placement does not match this invitation.", 409);
      if (current?.studentProfile && current.studentProfile.normalizedRollNumber !== invite.studentPlacement.normalizedRollNumber) throw new StaffInviteError("The existing roll number does not match this invitation.", 409);
    }
    const claimed = await transactionData.staffInvites.findOneAndUpdate(
      { _id: invite._id, tokenHash: invite.tokenHash, status: "ACTIVE", expiresAt: { $gt: now } },
      { $set: { normalizedEmail, status: "ACCEPTED", acceptedAt: now, acceptedByUserId: userId, updatedAt: now } },
      { returnDocument: "after", session },
    );
    if (!claimed) throw new StaffInviteError("This invitation has already been used.", 409);

    await transactionData.memberships.updateOne(
      { institutionId: invite.institutionId, userId },
      {
        $set: { role: invite.role, status: "APPROVED", updatedAt: now, ...(invite.role === "student" ? { studentInviteId: invite._id } : {}) },
        $setOnInsert: { createdAt: now },
        ...(invite.role === "student" ? {} : { $unset: { studentProfile: "", studentInviteId: "" } }),
      },
      { upsert: true, session },
    );
    if (invite.role === "student" && current?.studentProfile) {
      const placement = invite.studentPlacement!;
      await transactionData.studentEnrollments.updateOne({ institutionId: invite.institutionId, userId, termId: placement.termId }, { $set: { programId: placement.programId, batchId: placement.batchId, domainId: placement.domainId, classId: placement.classId, status: "APPROVED", updatedAt: now }, $setOnInsert: { createdAt: now } }, { upsert: true, session });
    }
    await transactionData.users.updateOne(
      { _id: userId, status: "ACTIVE" },
      { $set: { activeInstitutionId: invite.institutionId, updatedAt: now } },
      { session },
    );
    await transactionData.auditEvents.insertOne(
      {
        institutionId: invite.institutionId,
        actorId: userId,
        action: "STAFF_INVITE_ACCEPTED",
        resourceType: "staffInvite",
        resourceId: invite._id,
        after: { role: invite.role, normalizedEmail },
        createdAt: now,
      },
      { session },
    );
    return true;
  });

  return { institution, invite };
}
