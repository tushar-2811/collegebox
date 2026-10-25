import type { Db } from "mongodb";
import { NOT_INVITED_MESSAGE } from "@/lib/auth/invite-only";
import { collections } from "@/lib/db/models";

export class NotInvitedError extends Error {
  constructor() {
    super(NOT_INVITED_MESSAGE);
    this.name = "NotInvitedError";
  }
}

// CollegeBox is invite only: a Google account may sign in when it carries an invitation link, already belongs to a
// college (in any status, so paused members still see why), has an open invitation, or is a CollegeBox operator.
export async function isInvitedOrMember(database: Db, identity: { firebaseUid: string; normalizedEmail: string; inviteToken?: string }) {
  if (identity.inviteToken) return true;
  const data = collections(database);
  const invite = await data.staffInvites.findOne({ normalizedEmail: identity.normalizedEmail, status: "ACTIVE", expiresAt: { $gt: new Date() } }, { projection: { _id: 1 } });
  if (invite) return true;
  const user = await data.users.findOne({ $or: [{ firebaseUid: identity.firebaseUid }, { normalizedEmail: identity.normalizedEmail }] }, { projection: { _id: 1 } });
  if (!user) return false;
  const [membership, operator] = await Promise.all([
    data.memberships.findOne({ userId: user._id }, { projection: { _id: 1 } }),
    data.platformOperators.findOne({ userId: user._id, status: "ACTIVE" }, { projection: { _id: 1 } }),
  ]);
  return Boolean(membership || operator);
}
