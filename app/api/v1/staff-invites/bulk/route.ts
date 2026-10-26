import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { getDatabase, withTransaction } from "@/lib/db/mongodb";
import { collections } from "@/lib/db/models";
import { remindInvite, renewInvite, revokeInviteRecord, type InviteActionResult } from "@/lib/data/invite-actions";
import { renewedInvitationLinksWorkbook, type RenewedInvitationRow } from "@/lib/domain/roster";
import { emailConfigured } from "@/lib/email/outbox";
import { withApiGuard } from "@/lib/security/api-guard";

const inputSchema = z.object({
  action: z.enum(["resend", "revoke"]),
  ids: z.array(z.string().refine(ObjectId.isValid)).min(1).max(100),
  sendEmail: z.boolean().default(true),
});
const roleLabel = { student: "Student", teacher: "Teacher", admin: "Administrator" } as const;

// Resends or revokes many invitations in one go. "Resend" issues a fresh link to open invitations and, when email is on,
// a profile reminder to people who accepted but haven't finished. Invitations that can't take the action are skipped
// with a reason rather than failing the whole batch.
async function bulkInviteAction(request: Request) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin" || !user.onboardingComplete || !user.activeInstitutionId) return NextResponse.json({ error: "An active college administrator is required." }, { status: 403 });
  const parsed = inputSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Choose up to 100 invitations." }, { status: 400 });
  const { action, sendEmail } = parsed.data;
  if (action === "resend" && sendEmail && !emailConfigured()) return NextResponse.json({ error: "Email delivery is not configured. Untick Email invitation to create new links instead." }, { status: 503 });
  const institutionId = new ObjectId(user.activeInstitutionId);
  const ids = [...new Set(parsed.data.ids)].map((id) => new ObjectId(id));
  const data = collections(await getDatabase());
  const institution = await data.institutions.findOne({ _id: institutionId, status: "ACTIVE", registrationStatus: "APPROVED" });
  if (!institution) return NextResponse.json({ error: "College access is paused." }, { status: 403 });
  const recentlySent = new Set(action === "resend" ? (await data.emailOutbox.distinct("inviteId", { institutionId, inviteId: { $in: ids }, createdAt: { $gt: new Date(Date.now() - 60_000) } })).map((id) => String(id)) : []);

  const outcome = await withTransaction(async (database, session) => {
    const invites = await collections(database).staffInvites.find({ _id: { $in: ids }, institutionId }, { session }).toArray();
    const context = { database, session, institutionId, collegeName: institution.name, actorId: new ObjectId(user.id), now: new Date() };
    const done: string[] = [];
    const links: RenewedInvitationRow[] = [];
    const skipped: { id: string; email: string | null; reason: string }[] = [];
    for (const invite of invites) {
      let result: InviteActionResult;
      if (recentlySent.has(invite._id.toString())) result = { error: "Sent less than a minute ago.", status: 429 };
      else if (action === "revoke") result = await revokeInviteRecord(context, invite);
      else if (invite.status === "ACCEPTED") result = sendEmail ? await remindInvite(context, invite) : { error: "Profile reminders need email.", status: 409 };
      else result = await renewInvite(context, invite, sendEmail);
      if ("error" in result) { skipped.push({ id: invite._id.toString(), email: invite.normalizedEmail, reason: result.error }); continue; }
      done.push(invite._id.toString());
      if (result.inviteUrl && !result.emailQueued && invite.normalizedEmail) links.push({ email: invite.normalizedEmail, role: roleLabel[invite.role], inviteUrl: result.inviteUrl, expiresAt: result.expiresAt! });
    }
    for (const id of ids) if (!invites.some((invite) => invite._id.equals(id))) skipped.push({ id: id.toString(), email: null, reason: "Invitation not found." });
    return { done, links, skipped };
  });
  const linksWorkbook = outcome.links.length ? (await renewedInvitationLinksWorkbook(outcome.links)).toString("base64") : undefined;
  return NextResponse.json({ action, done: outcome.done.length, skipped: outcome.skipped, ...(linksWorkbook ? { linksWorkbook } : {}) });
}

export const POST = withApiGuard(bulkInviteAction, { limit: 10, recentAdmin: true });
