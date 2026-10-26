import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { getDatabase, withTransaction } from "@/lib/db/mongodb";
import { collections } from "@/lib/db/models";
import { remindInvite, renewInvite } from "@/lib/data/invite-actions";
import { emailConfigured } from "@/lib/email/outbox";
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
    const invite = await collections(transactionDatabase).staffInvites.findOne({ _id: inviteId, institutionId }, { session });
    if (!invite || !invite.normalizedEmail) return { error: "An email-bound invitation is required.", status: 404 };
    const context = { database: transactionDatabase, session, institutionId, collegeName: institution.name, actorId: new ObjectId(user.id), now: new Date() };
    if (parsed.data.action === "remind") return parsed.data.sendEmail ? remindInvite(context, invite) : { error: "Only accepted invitations can receive a profile reminder.", status: 409 };
    return renewInvite(context, invite, parsed.data.sendEmail);
  });
  return "error" in result ? NextResponse.json({ error: result.error }, { status: result.status }) : NextResponse.json(result);
}

export const POST = withApiGuard(resend, { limit: 5, recentAdmin: true });