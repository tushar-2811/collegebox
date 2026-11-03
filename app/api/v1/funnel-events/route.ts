import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { findInviteByToken } from "@/lib/auth/staff-invites";
import { countEvent, reachMilestone } from "@/lib/analytics/funnel";
import { getDatabase } from "@/lib/db/mongodb";
import { collections, type Milestone } from "@/lib/db/models";
import { withApiGuard } from "@/lib/security/api-guard";

// Steps only the phone knows about, sent by lib/analytics/track: first-time milestones, and counts of refusals and
// failures. Opening an invitation link is the one step before an account exists.
const MILESTONE_EVENTS: Record<string, Milestone> = { setup_shown: "setupShown", setup_done: "setupDone", location_allowed: "locationAllowed", notifications_allowed: "notificationsAllowed", install_prompt_shown: "installPromptShown", install_accepted: "installAccepted" };
const COUNTED_EVENTS = ["location_denied", "notifications_denied", "setup_skipped", "install_dismissed", "check_in_failed"] as const;
const REASONS = ["location_blocked", "location_weak", "offline_class_closed"] as const;

const eventSchema = z.union([
  z.object({ event: z.literal("invite_opened"), token: z.string().max(64) }),
  z.object({ event: z.enum(Object.keys(MILESTONE_EVENTS) as [string, ...string[]]) }),
  z.object({ event: z.enum(COUNTED_EVENTS), reason: z.enum(REASONS).optional() }),
]);

async function recordFunnelEvent(request: Request) {
  const parsed = eventSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Unknown event." }, { status: 400 });
  const input = parsed.data;
  if (input.event === "invite_opened" && "token" in input) {
    const database = await getDatabase();
    const invite = await findInviteByToken(database, input.token);
    if (invite && !invite.openedAt) await collections(database).staffInvites.updateOne({ _id: invite._id, openedAt: { $exists: false } }, { $set: { openedAt: new Date() } });
    return NextResponse.json({ ok: true });
  }
  const user = await getCurrentUser();
  if (!user?.activeInstitutionId) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const institutionId = new ObjectId(user.activeInstitutionId);
  const milestone = MILESTONE_EVENTS[input.event];
  if (milestone) await reachMilestone({ institutionId, userId: new ObjectId(user.id), role: user.role, milestone });
  else await countEvent({ institutionId, event: input.event, reason: "reason" in input ? input.reason ?? null : null, role: user.role });
  return NextResponse.json({ ok: true });
}

export const POST = withApiGuard(recordFunnelEvent, { limit: 30, maxBodyBytes: 1024 });
