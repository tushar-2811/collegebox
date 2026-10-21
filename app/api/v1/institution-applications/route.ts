import { ObjectId } from "mongodb";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { withTransaction } from "@/lib/db/mongodb";
import { collections } from "@/lib/db/models";
import { emailConfigured, emailOrigin, escapeEmailText, queueEmail } from "@/lib/email/outbox";
import { withApiGuard } from "@/lib/security/api-guard";

const inputSchema = z.object({ collegeName: z.string().trim().min(3).max(160), website: z.url().refine((value) => ["http:", "https:"].includes(new URL(value).protocol)), contactName: z.string().trim().min(2).max(100), contactPhone: z.string().trim().regex(/^\+?[0-9][0-9\s-]{7,22}$/), address: z.string().trim().min(10).max(400) });

async function apply(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in before registering a college." }, { status: 401 });
  const parsed = inputSchema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Enter valid college details." }, { status: 400 });
  const result = await withTransaction(async (database, session) => {
    const data = collections(database);
    const userId = new ObjectId(user.id);
    const existing = await data.institutionApplications.findOne({ applicantUserId: userId, status: "PENDING" }, { session });
    if (existing) return { id: existing._id.toString(), existing: true };
    const now = new Date();
    const applicationId = new ObjectId();
    const institutionId = new ObjectId();
    const base = parsed.data.collegeName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 100) || "college";
    await data.institutions.insertOne({ _id: institutionId, name: parsed.data.collegeName, slug: `${base}-${institutionId.toHexString()}`, timezone: "Asia/Kolkata", registrationStatus: "PENDING", status: "INACTIVE", createdByUserId: userId, createdAt: now, updatedAt: now }, { session });
    await data.institutionApplications.insertOne({ _id: applicationId, institutionId, applicantUserId: userId, applicantEmail: user.email.toLowerCase(), ...parsed.data, website: new URL(parsed.data.website).href, status: "PENDING", createdAt: now, updatedAt: now }, { session });
    if (emailConfigured()) {
      const url = `${emailOrigin()}/college/register`;
      await queueEmail(database, session, { institutionId, recipient: user.email, kind: "APPLICATION_UPDATE", message: { subject: "CollegeBox college application received", text: `Your application for ${parsed.data.collegeName} is awaiting verification. Status: ${url}`, html: `<p>Your application for ${escapeEmailText(parsed.data.collegeName)} is awaiting verification.</p><p><a href="${url}">Application status</a></p>` } });
    }
    await data.auditEvents.insertOne({ institutionId, actorId: userId, action: "COLLEGE_APPLICATION_SUBMITTED", resourceType: "institutionApplication", resourceId: applicationId, after: { status: "PENDING" }, createdAt: now }, { session });
    return { id: applicationId.toString(), existing: false };
  });
  return NextResponse.json({ ...result, redirectTo: "/college/register" }, { status: result.existing ? 200 : 201 });
}

export const POST = withApiGuard(apply, { limit: 5 });