import type { ObjectId } from "mongodb";
import { getDatabase } from "@/lib/db/mongodb";
import { collections, type Milestone } from "@/lib/db/models";
import type { UserRole } from "@/lib/domain/types";

// The operator funnel's own records, kept small on purpose: a person's milestones are one document that never grows,
// and repeated things (failures, refusals) are daily counts, not one record each. Nothing personal is stored beyond
// the account the milestones belong to. Recording never throws: it must not break what the person was doing.

const KEEP_DAYS = 120;
// Counted per day in Indian time, where the pilot colleges are.
const dayFormat = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" });

export async function countEvent(input: { institutionId: ObjectId | null; event: string; reason?: string | null; role?: UserRole | null }) {
  try {
    const now = new Date();
    await collections(await getDatabase()).funnelCounters.updateOne(
      { institutionId: input.institutionId, day: dayFormat.format(now), event: input.event, reason: input.reason ?? null, role: input.role ?? null },
      { $inc: { count: 1 }, $set: { lastAt: now }, $setOnInsert: { expiresAt: new Date(now.getTime() + KEEP_DAYS * 86_400_000) } },
      { upsert: true },
    ).catch((error: { code?: number }) => { if (error?.code !== 11000) throw error; });
  } catch (error) {
    console.error("Funnel count failed", { type: error instanceof Error ? error.name : "UnknownError" });
  }
}

// Records the first time a person reached a step; later times leave it as it is.
export async function reachMilestone(input: { institutionId: ObjectId; userId: ObjectId; role: UserRole; milestone: Milestone }) {
  try {
    const now = new Date();
    await collections(await getDatabase()).userMilestones.updateOne(
      { institutionId: input.institutionId, userId: input.userId },
      { $min: { [`steps.${input.milestone}`]: now }, $set: { role: input.role, updatedAt: now }, $setOnInsert: { createdAt: now } },
      { upsert: true },
    ).catch((error: { code?: number }) => { if (error?.code !== 11000) throw error; });
  } catch (error) {
    console.error("Milestone failed", { type: error instanceof Error ? error.name : "UnknownError" });
  }
}
