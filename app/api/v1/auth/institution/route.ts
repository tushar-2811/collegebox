import { ObjectId } from "mongodb";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser, dashboardFor } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db/mongodb";
import { collections } from "@/lib/db/models";
import { withApiGuard } from "@/lib/security/api-guard";

async function choose(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in before choosing a college." }, { status: 401 });
  const parsed = z.object({ institutionId: z.string().refine(ObjectId.isValid) }).safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: "Choose a valid college." }, { status: 400 });
  const institutionId = new ObjectId(parsed.data.institutionId);
  const data = collections(await getDatabase());
  const institution = await data.institutions.findOne({ _id: institutionId, status: "ACTIVE", registrationStatus: "APPROVED" });
  const membership = await data.memberships.findOne({ institutionId, userId: new ObjectId(user.id), status: "APPROVED" });
  if (!institution || !membership) return NextResponse.json({ error: "You do not have active access to this college." }, { status: 403 });
  await data.users.updateOne({ _id: new ObjectId(user.id), status: "ACTIVE" }, { $set: { activeInstitutionId: institutionId, updatedAt: new Date() } });
  return NextResponse.json({ redirectTo: dashboardFor({ ...user, role: membership.role, membershipStatus: membership.status, activeInstitutionId: institutionId.toString(), studentInviteId: membership.studentInviteId?.toString(), onboardingComplete: Boolean(membership.role === "student" ? membership.studentProfile : membership.staffProfile) }) });
}

export const POST = withApiGuard(choose, { limit: 30 });