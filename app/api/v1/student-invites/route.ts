import { ObjectId } from "mongodb";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { getDatabase, withTransaction } from "@/lib/db/mongodb";
import { collections, type StudentPlacement } from "@/lib/db/models";
import { parseStudentRoster } from "@/lib/domain/roster";
import { issueCollegeInvite, StaffInviteError, validateStudentPlacement } from "@/lib/auth/staff-invites";
import { emailConfigured } from "@/lib/email/outbox";
import { withApiGuard } from "@/lib/security/api-guard";

const inputSchema = z.object({ csvText: z.string().min(1).max(25_000), programId: z.string().refine(ObjectId.isValid), batchId: z.string().refine(ObjectId.isValid), domainId: z.string().refine(ObjectId.isValid), classId: z.string().refine(ObjectId.isValid), dryRun: z.boolean().default(true), rosterConfirmed: z.boolean().default(false), sendEmail: z.boolean().default(true) });

async function importRoster(request: Request) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin" || !user.onboardingComplete || !user.activeInstitutionId) return NextResponse.json({ error: "An active college administrator is required." }, { status: 403 });
  const parsed = inputSchema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: "Choose a valid class and roster CSV." }, { status: 400 });
  const input = parsed.data;
  if (!input.dryRun && !input.rosterConfirmed) return NextResponse.json({ error: "Confirm this roster against your college records." }, { status: 400 });
  if (!input.dryRun && input.sendEmail && !emailConfigured()) return NextResponse.json({ error: "Email delivery is not configured. Choose copy-link delivery." }, { status: 503 });
  let students;
  try { students = await parseStudentRoster(input.csvText); }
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
  const memberships = await data.memberships.find({ institutionId, $or: [{ userId: { $in: users.map((person) => person._id) } }, { "studentProfile.normalizedRollNumber": { $in: students.map((student) => student.rollNumber.toLowerCase()) } }] }).toArray();
  const activeInvites = await data.staffInvites.find({ institutionId, status: "ACTIVE", expiresAt: { $gt: new Date() }, $or: [{ normalizedEmail: { $in: emails } }, { "studentPlacement.normalizedRollNumber": { $in: students.map((student) => student.rollNumber.toLowerCase()) } }] }).toArray();
  const preview = students.map((student) => {
    const identity = userMap.get(student.email);
    const membership = identity ? memberships.find((member) => member.userId.equals(identity)) : null;
    const owner = memberships.find((member) => member.studentProfile?.normalizedRollNumber === student.rollNumber.toLowerCase());
    const invite = activeInvites.find((candidate) => candidate.normalizedEmail === student.email || candidate.studentPlacement?.normalizedRollNumber === student.rollNumber.toLowerCase());
    let status = "READY";
    if (owner && !owner.userId.equals(identity ?? "")) status = "ROLL_CONFLICT";
    else if (membership && (membership.role !== "student" || membership.status === "DEACTIVATED" || membership.status === "REJECTED")) status = "ACCESS_CONFLICT";
    else if (membership?.status === "APPROVED") status = "ALREADY_REGISTERED";
    else if (membership?.studentProfile && (membership.studentProfile.normalizedRollNumber !== student.rollNumber.toLowerCase() || !membership.studentProfile.classId.equals(base.classId) || !membership.studentProfile.batchId.equals(base.batchId))) status = "PLACEMENT_CONFLICT";
    else if (invite) status = invite.normalizedEmail === student.email && invite.role === "student" && invite.studentPlacement?.normalizedRollNumber === student.rollNumber.toLowerCase() && invite.studentPlacement.classId.equals(base.classId) && invite.studentPlacement.batchId.equals(base.batchId) ? "ALREADY_INVITED" : "INVITATION_CONFLICT";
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
      const placement: StudentPlacement = { ...base, fullName: student.fullName, rollNumber: student.rollNumber, normalizedRollNumber: student.rollNumber.toLowerCase(), labGroupId: labGroupFor(student.labGroup) };
      const invitation = await issueCollegeInvite(transactionDatabase, session, { institutionId, actorId: new ObjectId(user.id), collegeName: institution.name, email: student.email, role: "student", sendEmail: input.sendEmail, studentPlacement: placement });
      results.push({ ...student, ...invitation });
    }
    return results;
  });
  return NextResponse.json({ issued, skipped: preview.length - issued.length });
}

export const POST = withApiGuard(importRoster, { limit: 5, recentAdmin: true });