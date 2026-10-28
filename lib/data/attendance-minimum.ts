import "server-only";

import { ObjectId } from "mongodb";
import type { AppUser } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db/mongodb";
import { collections } from "@/lib/db/models";
import { DEFAULT_MINIMUM_ATTENDANCE } from "@/lib/domain/attendance-buffer";

// The signed-in user's college attendance minimum, in percent.
export async function getAttendanceMinimum(user: AppUser) {
  if (!user.activeInstitutionId) return DEFAULT_MINIMUM_ATTENDANCE;
  const institution = await collections(await getDatabase()).institutions.findOne({ _id: new ObjectId(user.activeInstitutionId) }, { projection: { minimumAttendancePercent: 1 } });
  return institution?.minimumAttendancePercent ?? DEFAULT_MINIMUM_ATTENDANCE;
}
