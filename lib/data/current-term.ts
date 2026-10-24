import "server-only";

import type { ClientSession, ObjectId } from "mongodb";
import type { CollegeBoxCollections } from "@/lib/db/models";

// The batch's active semester, used to decide whether a teacher may still regularize a session's records.
export async function currentTermId(data: CollegeBoxCollections, institutionId: ObjectId, batchId: ObjectId, session?: ClientSession) {
  const batch = await data.batches.findOne({ _id: batchId, institutionId }, { projection: { activeTermId: 1 }, session });
  return batch?.activeTermId.toString() ?? null;
}
