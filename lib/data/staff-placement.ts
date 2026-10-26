import "server-only";

import type { ClientSession, Db, ObjectId } from "mongodb";
import { collections } from "@/lib/db/models";

// The details an administrator entered for this teacher in a staff sheet, from the invitation they accepted.
export async function acceptedStaffPlacement(database: Db, institutionId: ObjectId, userId: ObjectId, session?: ClientSession) {
  const invite = await collections(database).staffInvites.findOne({ institutionId, acceptedByUserId: userId, status: "ACCEPTED", role: "teacher", staffPlacement: { $exists: true } }, { sort: { acceptedAt: -1 }, session });
  return invite?.staffPlacement ?? null;
}
