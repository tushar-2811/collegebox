import { ObjectId } from "mongodb";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { withTransaction } from "@/lib/db/mongodb";
import { collections } from "@/lib/db/models";
import { issueCollegeInvite } from "@/lib/auth/staff-invites";
import { emailConfigured, emailOrigin, escapeEmailText, queueEmail } from "@/lib/email/outbox";
import { withApiGuard } from "@/lib/security/api-guard";

const inputSchema = z.object({ decision: z.enum(["approve", "reject"]), reason: z.string().trim().min(5).max(500), sendEmail: z.boolean().default(true) });

async function review(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user?.isPlatformOperator) return NextResponse.json({ error: "CollegeBox operator access is required." }, { status: 403 });
  const { id } = await params;
  const parsed = inputSchema.safeParse(await request.json());
  if (!ObjectId.isValid(id) || !parsed.success) return NextResponse.json({ error: "Choose a decision and provide the verification reason." }, { status: 400 });
  if (parsed.data.sendEmail && !emailConfigured()) return NextResponse.json({ error: "Email delivery is not configured. Choose private-link delivery." }, { status: 503 });
  const result = await withTransaction(async (database, session) => {
    const data = collections(database);
    const actorId = new ObjectId(user.id);
    if (!await data.platformOperators.findOne({ userId: actorId, status: "ACTIVE" }, { session })) return { error: "Operator access is no longer active.", status: 403 };
    const application = await data.institutionApplications.findOne({ _id: new ObjectId(id), status: "PENDING" }, { session });
    if (!application) return { error: "Application was not found or has already been reviewed.", status: 409 };
    const now = new Date();
    const status = parsed.data.decision === "approve" ? "APPROVED" : "REJECTED";
    const changed = await data.institutionApplications.updateOne({ _id: application._id, status: "PENDING" }, { $set: { status, reviewReason: parsed.data.reason, reviewedBy: actorId, reviewedAt: now, updatedAt: now } }, { session });
    if (!changed.modifiedCount) return { error: "Application changed. Refresh before reviewing it.", status: 409 };
    await data.institutions.updateOne({ _id: application.institutionId, registrationStatus: "PENDING" }, { $set: { registrationStatus: status, status: status === "APPROVED" ? "ACTIVE" : "INACTIVE", updatedAt: now } }, { session });
    let invitation: { id: string; inviteUrl: string; emailQueued: boolean; expiresAt: string } | undefined;
    if (status === "APPROVED") invitation = await issueCollegeInvite(database, session, { institutionId: application.institutionId, collegeName: application.collegeName, email: application.applicantEmail, role: "admin", actorId, sendEmail: parsed.data.sendEmail });
    else if (parsed.data.sendEmail) {
      const url = `${emailOrigin()}/college/register`;
      await queueEmail(database, session, { institutionId: application.institutionId, recipient: application.applicantEmail, kind: "APPLICATION_UPDATE", message: { subject: "CollegeBox college application update", text: `Your college application was not approved. ${parsed.data.reason}\nStatus: ${url}`, html: `<p>Your college application was not approved.</p><p>${escapeEmailText(parsed.data.reason)}</p><p><a href="${url}">Application status</a></p>` } });
    }
    await data.auditEvents.insertOne({ institutionId: application.institutionId, actorId, action: `COLLEGE_APPLICATION_${status}`, resourceType: "institutionApplication", resourceId: application._id, before: { status: "PENDING" }, after: { status, reason: parsed.data.reason }, createdAt: now }, { session });
    return { status, invitation };
  });
  return typeof result.status === "number" ? NextResponse.json({ error: result.error }, { status: result.status }) : NextResponse.json(result);
}

export const POST = withApiGuard(review, { limit: 10, recentAdmin: true });