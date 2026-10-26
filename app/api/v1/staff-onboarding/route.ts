import { NextResponse } from "next/server";
import { MongoServerError, ObjectId } from "mongodb";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { getDatabase, withTransaction } from "@/lib/db/mongodb";
import { collections } from "@/lib/db/models";
import { acceptedStaffPlacement } from "@/lib/data/staff-placement";
import { PHONE_PATTERN } from "@/lib/domain/roster";
import { withApiGuard } from "@/lib/security/api-guard";

const optionalText = (maximum: number) => z.string().trim().max(maximum).optional().transform((value) => value || null);
const staffProfileSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  designation: z.string().trim().min(2).max(80),
  employeeId: optionalText(40),
  phoneNumber: optionalText(24).refine((value) => value === null || PHONE_PATTERN.test(value), "Enter a valid phone number."),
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
  // A teacher invited from a staff sheet keeps the administrator's employee ID and must give a phone number;
  // the other details were only prefilled and can be corrected.
  const placement = user.role === "teacher" ? await acceptedStaffPlacement(database, institutionId, userId) : null;
  if (placement && !parsed.data.phoneNumber) return NextResponse.json({ error: "Enter your phone number." }, { status: 400 });
  const employeeId = placement?.employeeId ?? parsed.data.employeeId;
  const staffProfile = { ...parsed.data, employeeId, ...(employeeId ? { normalizedEmployeeId: employeeId.toLowerCase() } : {}) };

  try {
    await withTransaction(async (transactionDatabase, session) => {
      const data = collections(transactionDatabase);
      await data.memberships.updateOne(
        { _id: membership._id, institutionId, userId, role: user.role, status: "APPROVED" },
        { $set: { staffProfile, updatedAt: now } },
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
  } catch (error) {
    if (error instanceof MongoServerError && error.code === 11000) return NextResponse.json({ error: "Another staff member at your college already uses this employee ID. Check it with your college administrator." }, { status: 409 });
    throw error;
  }

  return NextResponse.json({ ok: true, redirectTo: user.role === "admin" ? "/admin/setup" : "/teacher" });
}

export const POST = withApiGuard(completeStaffProfile, { limit: 10, recentAdmin: true });
