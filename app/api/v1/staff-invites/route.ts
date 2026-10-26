import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { issueCollegeInvite, StaffInviteError, validateStudentPlacement } from "@/lib/auth/staff-invites";
import { getDatabase, withTransaction } from "@/lib/db/mongodb";
import { collections } from "@/lib/db/models";
import { withApiGuard } from "@/lib/security/api-guard";
import { emailConfigured } from "@/lib/email/outbox";
import type { StudentPlacement } from "@/lib/db/models";

const createInviteSchema = z.object({
  email: z.email().trim().toLowerCase(),
  role: z.enum(["student", "teacher", "admin"]),
  sendEmail: z.boolean().default(true),
  studentPlacement: z.object({ fullName: z.string().trim().min(2).max(100), rollNumber: z.string().trim().min(1).max(40), enrollmentNumber: z.string().trim().min(2).max(40), programId: z.string().refine(ObjectId.isValid), batchId: z.string().refine(ObjectId.isValid), domainId: z.string().refine(ObjectId.isValid), classId: z.string().refine(ObjectId.isValid) }).optional(),
});

async function createInvite(request: Request) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin" || !user.onboardingComplete || !user.activeInstitutionId) {
    return NextResponse.json({ error: "Only an active college administrator can invite staff." }, { status: 403 });
  }

  const parsed = createInviteSchema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: "Enter a valid Google email and staff role." }, { status: 400 });
  if (parsed.data.sendEmail && !emailConfigured()) return NextResponse.json({ error: "Email delivery is not configured. Choose copy-link delivery or contact the operator." }, { status: 503 });

  const database = await getDatabase();
  const data = collections(database);
  const institutionId = new ObjectId(user.activeInstitutionId);
  const actorId = new ObjectId(user.id);
  const now = new Date();
  const institution = await data.institutions.findOne({ _id: institutionId, status: "ACTIVE", registrationStatus: "APPROVED" });
  if (!institution) return NextResponse.json({ error: "College access is paused." }, { status: 403 });
  let placement: StudentPlacement | undefined;
  if (parsed.data.role === "student") {
    const requested = parsed.data.studentPlacement;
    if (!requested) return NextResponse.json({ error: "A verified student academic placement is required." }, { status: 400 });
    const batch = await data.batches.findOne({ _id: new ObjectId(requested.batchId), institutionId, programId: new ObjectId(requested.programId), status: "ACTIVE" });
    if (!batch) return NextResponse.json({ error: "Choose an active batch." }, { status: 400 });
    placement = { fullName: requested.fullName, rollNumber: requested.rollNumber, normalizedRollNumber: requested.rollNumber.toLowerCase(), enrollmentNumber: requested.enrollmentNumber, normalizedEnrollmentNumber: requested.enrollmentNumber.toLowerCase(), programId: new ObjectId(requested.programId), batchId: batch._id, termId: batch.activeTermId, domainId: new ObjectId(requested.domainId), classId: new ObjectId(requested.classId) };
    try { await validateStudentPlacement(database, institutionId, placement); }
    catch (error) { if (error instanceof StaffInviteError) return NextResponse.json({ error: error.message }, { status: error.status }); throw error; }
    const owner = await data.memberships.findOne({ institutionId, "studentProfile.normalizedRollNumber": placement.normalizedRollNumber });
    const identity = owner ? await data.users.findOne({ _id: owner.userId, normalizedEmail: parsed.data.email }) : null;
    if (owner && !identity) return NextResponse.json({ error: "This roll number is already associated with another account." }, { status: 409 });
  }
  const existingUser = await data.users.findOne({ normalizedEmail: parsed.data.email });
  if (existingUser) {
    const existingMembership = await data.memberships.findOne({ institutionId, userId: existingUser._id, status: "APPROVED" });
    if (existingMembership) return NextResponse.json({ error: "This Google account is already an active college member." }, { status: 409 });
  }

  await data.staffInvites.updateMany(
    { institutionId, normalizedEmail: parsed.data.email, status: "ACTIVE", expiresAt: { $lte: now } },
    { $set: { status: "REVOKED", updatedAt: now } },
  );
  const duplicate = await data.staffInvites.findOne({ institutionId, normalizedEmail: parsed.data.email, status: "ACTIVE", expiresAt: { $gt: now } });
  if (duplicate) return NextResponse.json({ error: "An active invitation already exists for this email." }, { status: 409 });

  const issued = await withTransaction((transactionDatabase, session) => issueCollegeInvite(transactionDatabase, session, { institutionId, actorId, collegeName: institution.name, email: parsed.data.email, role: parsed.data.role, sendEmail: parsed.data.sendEmail, studentPlacement: placement }));

  return NextResponse.json({
    invite: {
      id: issued.id,
      email: parsed.data.email,
      role: parsed.data.role,
      status: "ACTIVE",
      expiresAt: issued.expiresAt,
    },
    inviteUrl: issued.inviteUrl,
    emailQueued: issued.emailQueued,
  }, { status: 201 });
}

export const POST = withApiGuard(createInvite, { limit: 15, recentAdmin: true });
