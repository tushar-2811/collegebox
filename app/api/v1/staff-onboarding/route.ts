import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { getDatabase, withTransaction } from "@/lib/db/mongodb";
import { collections } from "@/lib/db/models";
import { withApiGuard } from "@/lib/security/api-guard";

const optionalText = (maximum: number) => z.string().trim().max(maximum).optional().transform((value) => value || null);
const staffProfileSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  designation: z.string().trim().min(2).max(80),
  employeeId: optionalText(40),
  phoneNumber: optionalText(24).refine((value) => value === null || /^\+?[0-9][0-9\s-]{7,22}$/.test(value), "Enter a valid phone number."),
});

async function completeStaffProfile(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in through your staff invitation first." }, { status: 401 });
  if (user.role === "student" || !user.activeInstitutionId) {
    return NextResponse.json({ error: "A valid teacher or administrator invitation is required." }, { status: 403 });
  }

  const parsed = staffProfileSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Enter valid staff details." }, { status: 400 });
  }

  const database = await getDatabase();
  const institutionId = new ObjectId(user.activeInstitutionId);
  const userId = new ObjectId(user.id);
  const now = new Date();
  const membership = await collections(database).memberships.findOne({
    institutionId,
    userId,
    role: user.role,
    status: "APPROVED",
  });
  if (!membership) return NextResponse.json({ error: "Your staff membership is not active." }, { status: 403 });

  await withTransaction(async (transactionDatabase, session) => {
    const data = collections(transactionDatabase);
    await data.memberships.updateOne(
      { _id: membership._id, institutionId, userId, role: user.role, status: "APPROVED" },
      { $set: { staffProfile: parsed.data, updatedAt: now } },
      { session },
    );
    await data.users.updateOne(
      { _id: userId, status: "ACTIVE" },
      { $set: { displayName: parsed.data.fullName, updatedAt: now } },
      { session },
    );
    await data.auditEvents.insertOne(
      {
        institutionId,
        actorId: userId,
        action: "STAFF_PROFILE_COMPLETED",
        resourceType: "membership",
        resourceId: membership._id,
        after: { role: user.role, designation: parsed.data.designation },
        createdAt: now,
      },
      { session },
    );
    return true;
  });

  return NextResponse.json({ ok: true, redirectTo: user.role === "admin" ? "/admin/setup" : "/teacher" });
}

export const POST = withApiGuard(completeStaffProfile, { limit: 10, recentAdmin: true });
