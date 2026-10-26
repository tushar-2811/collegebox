import { MongoServerError, ObjectId } from "mongodb";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { getDatabase, withTransaction } from "@/lib/db/mongodb";
import { collections, type StaffPlacement } from "@/lib/db/models";
import { MAX_ROSTER_BYTES, parseTeacherRoster, teacherInvitationLinksWorkbook, teacherRosterTemplate } from "@/lib/domain/roster";
import { issueCollegeInvite } from "@/lib/auth/staff-invites";
import { emailConfigured } from "@/lib/email/outbox";
import { withApiGuard } from "@/lib/security/api-guard";

const inputSchema = z.object({ fileBase64: z.string().min(1).max(Math.ceil(MAX_ROSTER_BYTES / 3) * 4), dryRun: z.boolean().default(true), rosterConfirmed: z.boolean().default(false), sendEmail: z.boolean().default(true) });

// Bulk teacher invitations from an Excel sheet of name, employee ID, phone, email and designation.
// A dry run returns each row's status; the real run issues invitations that carry the details for onboarding.
async function importTeachers(request: Request) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin" || !user.onboardingComplete || !user.activeInstitutionId) return NextResponse.json({ error: "An active college administrator is required." }, { status: 403 });
  const parsed = inputSchema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: "Choose a teacher Excel file." }, { status: 400 });
  const input = parsed.data;
  if (!input.dryRun && !input.rosterConfirmed) return NextResponse.json({ error: "Confirm this sheet against your college records." }, { status: 400 });
  if (!input.dryRun && input.sendEmail && !emailConfigured()) return NextResponse.json({ error: "Email delivery is not configured. Choose copy-link delivery." }, { status: 503 });
  let teachers;
  try { teachers = await parseTeacherRoster(Buffer.from(input.fileBase64, "base64")); }
  catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Invalid teacher sheet." }, { status: 400 }); }
  const institutionId = new ObjectId(user.activeInstitutionId);
  const data = collections(await getDatabase());
  const institution = await data.institutions.findOne({ _id: institutionId, status: "ACTIVE", registrationStatus: "APPROVED" });
  if (!institution) return NextResponse.json({ error: "The college is unavailable." }, { status: 409 });

  const emails = teachers.map((teacher) => teacher.email);
  const users = await data.users.find({ normalizedEmail: { $in: emails } }, { projection: { normalizedEmail: 1 } }).toArray();
  const userByEmail = new Map(users.map((person) => [person.normalizedEmail, person._id]));
  // Staff are few per college, so compare employee IDs in memory; this also covers profiles saved before the ID was normalized.
  const memberships = await data.memberships.find({ institutionId, $or: [{ userId: { $in: users.map((person) => person._id) } }, { "staffProfile.employeeId": { $type: "string" } }] }, { projection: { userId: 1, role: 1, status: 1, "staffProfile.employeeId": 1 } }).toArray();
  const activeInvites = await data.staffInvites.find({ institutionId, status: "ACTIVE", expiresAt: { $gt: new Date() }, $or: [{ normalizedEmail: { $in: emails } }, { "staffPlacement.normalizedEmployeeId": { $in: teachers.map((teacher) => teacher.employeeId.toLowerCase()) } }] }).toArray();
  const preview = teachers.map((teacher) => {
    const identity = userByEmail.get(teacher.email);
    const membership = identity ? memberships.find((member) => member.userId.equals(identity)) : null;
    const employeeId = teacher.employeeId.toLowerCase();
    const idOwner = memberships.find((member) => member.staffProfile?.employeeId?.toLowerCase() === employeeId && !member.userId.equals(identity ?? ""));
    const idInvite = activeInvites.find((invite) => invite.staffPlacement?.normalizedEmployeeId === employeeId && invite.normalizedEmail !== teacher.email);
    const invite = activeInvites.find((candidate) => candidate.normalizedEmail === teacher.email);
    let status = "READY";
    if (membership && (membership.role !== "teacher" || membership.status === "DEACTIVATED" || membership.status === "REJECTED")) status = "ACCESS_CONFLICT";
    else if (membership) status = "ALREADY_REGISTERED";
    else if (idOwner || idInvite) status = "EMPLOYEE_ID_CONFLICT";
    else if (invite) status = invite.role === "teacher" && invite.staffPlacement?.normalizedEmployeeId === employeeId ? "ALREADY_INVITED" : "INVITATION_CONFLICT";
    return { ...teacher, status };
  });
  if (input.dryRun) return NextResponse.json({ rows: preview, ready: preview.filter((teacher) => teacher.status === "READY").length });
  if (preview.some((teacher) => teacher.status.endsWith("CONFLICT"))) return NextResponse.json({ error: "Resolve the conflicts before inviting.", rows: preview }, { status: 409 });

  try {
    const issued = await withTransaction(async (transactionDatabase, session) => {
      const transactionData = collections(transactionDatabase);
      await transactionData.staffInvites.updateMany({ institutionId, normalizedEmail: { $in: emails }, status: "ACTIVE", expiresAt: { $lte: new Date() } }, { $set: { status: "REVOKED", updatedAt: new Date() } }, { session });
      const results = [];
      for (const teacher of preview.filter((candidate) => candidate.status === "READY")) {
        const placement: StaffPlacement = { fullName: teacher.fullName, designation: teacher.designation, employeeId: teacher.employeeId, normalizedEmployeeId: teacher.employeeId.toLowerCase(), phoneNumber: teacher.phoneNumber };
        const invitation = await issueCollegeInvite(transactionDatabase, session, { institutionId, actorId: new ObjectId(user.id), collegeName: institution.name, email: teacher.email, role: "teacher", sendEmail: input.sendEmail, staffPlacement: placement });
        results.push({ ...teacher, ...invitation });
      }
      return results;
    });
    const linksWorkbook = (await teacherInvitationLinksWorkbook(issued)).toString("base64");
    return NextResponse.json({ issued, skipped: preview.length - issued.length, linksWorkbook });
  } catch (error) {
    if (error instanceof MongoServerError && error.code === 11000) return NextResponse.json({ error: "Someone else invited one of these teachers or employee IDs just now. Preview the sheet again." }, { status: 409 });
    throw error;
  }
}

// The Excel template admins fill in: Full name, Employee ID, Phone number, Email, Designation.
async function downloadTemplate() {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin" || !user.onboardingComplete) return NextResponse.json({ error: "An active college administrator is required." }, { status: 403 });
  return new NextResponse(new Uint8Array(await teacherRosterTemplate()), { headers: { "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "content-disposition": 'attachment; filename="collegebox-teacher-roster.xlsx"', "cache-control": "private, no-store" } });
}

export const GET = withApiGuard(downloadTemplate, { limit: 20 });
// The sheet arrives as a base64 Excel file, so this route allows a larger body than the 32 KB default.
export const POST = withApiGuard(importTeachers, { limit: 5, recentAdmin: true, maxBodyBytes: 300_000 });
