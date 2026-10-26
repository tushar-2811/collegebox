import { ObjectId } from "mongodb";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { getDatabase, withTransaction } from "@/lib/db/mongodb";
import { collections, type StudentPlacement } from "@/lib/db/models";
import { studentInvitationLinksWorkbook, MAX_ROSTER_BYTES, parseStudentRoster, studentRosterTemplate } from "@/lib/domain/roster";
import { issueCollegeInvite, StaffInviteError, validateStudentPlacement } from "@/lib/auth/staff-invites";
import { emailConfigured } from "@/lib/email/outbox";
import { withApiGuard } from "@/lib/security/api-guard";

const inputSchema = z.object({ fileBase64: z.string().min(1).max(Math.ceil(MAX_ROSTER_BYTES / 3) * 4), programId: z.string().refine(ObjectId.isValid), batchId: z.string().refine(ObjectId.isValid), domainId: z.string().refine(ObjectId.isValid), classId: z.string().refine(ObjectId.isValid), dryRun: z.boolean().default(true), rosterConfirmed: z.boolean().default(false), sendEmail: z.boolean().default(true) });

async function importRoster(request: Request) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin" || !user.onboardingComplete || !user.activeInstitutionId) return NextResponse.json({ error: "An active college administrator is required." }, { status: 403 });
  const parsed = inputSchema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: "Choose a valid class and roster Excel file." }, { status: 400 });
  const input = parsed.data;
  if (!input.dryRun && !input.rosterConfirmed) return NextResponse.json({ error: "Confirm this roster against your college records." }, { status: 400 });
  if (!input.dryRun && input.sendEmail && !emailConfigured()) return NextResponse.json({ error: "Email delivery is not configured. Choose copy-link delivery." }, { status: 503 });
  let students;
  try { students = await parseStudentRoster(Buffer.from(input.fileBase64, "base64")); }
  catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Invalid roster." }, { status: 400 }); }
  const institutionId = new ObjectId(user.activeInstitutionId);
  const database = await getDatabase();
  const data = collections(database);
  const institution = await data.institutions.findOne({ _id: institutionId, status: "ACTIVE", registrationStatus: "APPROVED" });
  const batch = await data.batches.findOne({ _id: new ObjectId(input.batchId), institutionId, programId: new ObjectId(input.programId), status: "ACTIVE" });
  if (!institution || !batch) return NextResponse.json({ error: "The college or batch is unavailable." }, { status: 409 });
  const base = { programId: new ObjectId(input.programId), batchId: batch._id, termId: batch.activeTermId, domainId: new ObjectId(input.domainId), classId: new ObjectId(input.classId) };
  let labGroups: { _id: ObjectId; code: string }[] = [];
  try { labGroups = (await validateStudentPlacement(database, institutionId, { ...base, fullName: "Roster", rollNumber: "roster", normalizedRollNumber: "roster" })).classOption.labGroups ?? []; }
  catch (error) { if (error instanceof StaffInviteError) return NextResponse.json({ error: error.message }, { status: error.status }); throw error; }
  // Optional labGroup column: a group code of this class (e.g. G1).
  const labGroupFor = (code?: string) => (code ? labGroups.find((group) => group.code.toUpperCase() === code)?._id ?? null : null);
  const emails = students.map((student) => student.email);
  const users = await data.users.find({ normalizedEmail: { $in: emails } }, { projection: { normalizedEmail: 1 } }).toArray();
  const userMap = new Map(users.map((person) => [person.normalizedEmail, person._id]));
  const rolls = students.map((student) => student.rollNumber.toLowerCase());
  const enrollments = students.map((student) => student.enrollmentNumber.toLowerCase());
  const memberships = await data.memberships.find({ institutionId, $or: [{ userId: { $in: users.map((person) => person._id) } }, { "studentProfile.normalizedRollNumber": { $in: rolls } }, { "studentProfile.normalizedEnrollmentNumber": { $in: enrollments } }] }).toArray();
  const activeInvites = await data.staffInvites.find({ institutionId, status: "ACTIVE", expiresAt: { $gt: new Date() }, $or: [{ normalizedEmail: { $in: emails } }, { "studentPlacement.normalizedRollNumber": { $in: rolls } }, { "studentPlacement.normalizedEnrollmentNumber": { $in: enrollments } }] }).toArray();
  const preview = students.map((student) => {
    const identity = userMap.get(student.email);
    const membership = identity ? memberships.find((member) => member.userId.equals(identity)) : null;
    const roll = student.rollNumber.toLowerCase();
    const enrollment = student.enrollmentNumber.toLowerCase();
    const owner = memberships.find((member) => member.studentProfile?.normalizedRollNumber === roll);
    const enrollmentOwner = memberships.find((member) => member.studentProfile?.normalizedEnrollmentNumber === enrollment);
    const invite = activeInvites.find((candidate) => candidate.normalizedEmail === student.email || candidate.studentPlacement?.normalizedRollNumber === roll || candidate.studentPlacement?.normalizedEnrollmentNumber === enrollment);
    let status = "READY";
    if (owner && !owner.userId.equals(identity ?? "")) status = "ROLL_CONFLICT";
    else if (enrollmentOwner && !enrollmentOwner.userId.equals(identity ?? "")) status = "ENROLLMENT_CONFLICT";
    else if (membership && (membership.role !== "student" || membership.status === "DEACTIVATED" || membership.status === "REJECTED")) status = "ACCESS_CONFLICT";
    else if (membership?.status === "APPROVED") status = "ALREADY_REGISTERED";
    else if (membership?.studentProfile && (membership.studentProfile.normalizedRollNumber !== student.rollNumber.toLowerCase() || !membership.studentProfile.classId.equals(base.classId) || !membership.studentProfile.batchId.equals(base.batchId))) status = "PLACEMENT_CONFLICT";
    else if (invite) status = invite.normalizedEmail === student.email && invite.role === "student" && invite.studentPlacement?.normalizedRollNumber === roll && invite.studentPlacement.normalizedEnrollmentNumber === enrollment && invite.studentPlacement.classId.equals(base.classId) && invite.studentPlacement.batchId.equals(base.batchId) ? "ALREADY_INVITED" : "INVITATION_CONFLICT";
    if (status === "READY" && student.labGroup && !labGroupFor(student.labGroup)) status = "LAB_GROUP_CONFLICT";
    return { ...student, status };
  });
  if (input.dryRun) return NextResponse.json({ rows: preview, ready: preview.filter((student) => student.status === "READY").length });
  if (preview.some((student) => student.status.endsWith("CONFLICT"))) return NextResponse.json({ error: "Resolve roster conflicts before importing.", rows: preview }, { status: 409 });
  const issued = await withTransaction(async (transactionDatabase, session) => {
    const transactionData = collections(transactionDatabase);
    await transactionData.staffInvites.updateMany({ institutionId, normalizedEmail: { $in: emails }, status: "ACTIVE", expiresAt: { $lte: new Date() } }, { $set: { status: "REVOKED", updatedAt: new Date() } }, { session });
    const results = [];
    for (const student of preview.filter((candidate) => candidate.status === "READY")) {
      const placement: StudentPlacement = { ...base, fullName: student.fullName, rollNumber: student.rollNumber, normalizedRollNumber: student.rollNumber.toLowerCase(), enrollmentNumber: student.enrollmentNumber, normalizedEnrollmentNumber: student.enrollmentNumber.toLowerCase(), labGroupId: labGroupFor(student.labGroup) };
      const invitation = await issueCollegeInvite(transactionDatabase, session, { institutionId, actorId: new ObjectId(user.id), collegeName: institution.name, email: student.email, role: "student", sendEmail: input.sendEmail, studentPlacement: placement });
      results.push({ ...student, ...invitation });
    }
    return results;
  });
  const linksWorkbook = (await studentInvitationLinksWorkbook(issued)).toString("base64");
  return NextResponse.json({ issued, skipped: preview.length - issued.length, linksWorkbook });
}

// The Excel template admins fill in: Roll number, Enrollment number, Full name, Email, Lab group.
async function downloadTemplate() {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin" || !user.onboardingComplete) return NextResponse.json({ error: "An active college administrator is required." }, { status: 403 });
  return new NextResponse(new Uint8Array(await studentRosterTemplate()), { headers: { "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "content-disposition": 'attachment; filename="collegebox-student-roster.xlsx"', "cache-control": "private, no-store" } });
}

export const GET = withApiGuard(downloadTemplate, { limit: 20 });
// The roster arrives as a base64 Excel file, so this route allows a larger body than the 32 KB default.
export const POST = withApiGuard(importRoster, { limit: 5, recentAdmin: true, maxBodyBytes: 300_000 });