import { ObjectId, type WithId } from "mongodb";
import type { AppUser } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db/mongodb";
import { collections, type MembershipDocument } from "@/lib/db/models";
import { serverEnv } from "@/lib/env";
import { checkStudentIdToken, signStudentIdToken, STUDENT_ID_TOKEN_TTL_MS, studentIdKey } from "@/lib/security/student-id-token";

// The digital student ID card: what it shows, the signed token behind its QR, and what a scan reveals. A scan shows
// only what a printed college ID shows (photo, name, roll number, college, course, batch), never the date of birth,
// email or phone.

export type StudentIdCard = {
  membershipId: string;
  fullName: string;
  photoUrl: string | null;
  rollNumber: string;
  enrollmentNumber: string | null;
  college: string;
  program: string;
  branch: string;
  className: string;
  semester: string;
  batch: string | null;
};

export type StudentIdVerification =
  | { status: "valid"; card: StudentIdCard; issuedAt: number }
  | { status: "expired"; issuedAt: number }
  | { status: "inactive" }
  | { status: "invalid" }
  | { status: "unavailable" };

// The QR only works when the server has its secret; without it the card shows no QR.
function tokenKey() {
  return serverEnv.LOCATION_ENCRYPTION_KEY ? studentIdKey(serverEnv.LOCATION_ENCRYPTION_KEY) : null;
}

export function studentIdAvailable() {
  return tokenKey() !== null;
}

async function cardFor(membership: WithId<MembershipDocument>, fallbackName: string, photoUrl: string | null): Promise<StudentIdCard | null> {
  const data = collections(await getDatabase());
  const profile = membership.studentProfile;
  if (!profile) return null;
  const [institution, program, term, batch] = await Promise.all([
    data.institutions.findOne({ _id: membership.institutionId }, { projection: { name: 1 } }),
    data.programs.findOne({ _id: profile.programId, institutionId: membership.institutionId }),
    data.academicTerms.findOne({ _id: profile.termId, institutionId: membership.institutionId }, { projection: { name: 1 } }),
    data.batches.findOne({ _id: profile.batchId, institutionId: membership.institutionId }, { projection: { startYear: 1, endYear: 1 } }),
  ]);
  const domain = program?.domains.find((candidate) => candidate._id.equals(profile.domainId));
  const classOption = domain?.classes.find((candidate) => candidate._id.equals(profile.classId));
  return {
    membershipId: membership._id.toString(),
    fullName: String(profile.fullName || fallbackName),
    photoUrl,
    rollNumber: String(profile.rollNumber ?? ""),
    enrollmentNumber: profile.enrollmentNumber ? String(profile.enrollmentNumber) : null,
    college: institution?.name ?? "",
    program: program?.name ?? "",
    branch: domain?.name ?? "",
    className: classOption?.name ?? "",
    semester: term?.name ?? "",
    batch: batch ? `${batch.startYear}–${batch.endYear}` : null,
  };
}

// The signed-in student's own card, or null if they have no approved student membership.
export async function getStudentIdCard(user: AppUser): Promise<StudentIdCard | null> {
  if (!user.activeInstitutionId) return null;
  const membership = await collections(await getDatabase()).memberships.findOne({ institutionId: new ObjectId(user.activeInstitutionId), userId: new ObjectId(user.id), role: "student", status: "APPROVED" });
  return membership ? cardFor(membership, user.name, user.avatarUrl) : null;
}

// A fresh token for the student's own card, or null when the QR is turned off.
export function issueStudentIdToken(card: StudentIdCard, now = Date.now()) {
  const key = tokenKey();
  if (!key) return null;
  return { token: signStudentIdToken(card.membershipId, key, now), expiresAt: now + STUDENT_ID_TOKEN_TTL_MS };
}

// What a scanned QR shows. A valid token for a student who has since left the college shows as inactive.
export async function verifyStudentId(token: string, now = Date.now()): Promise<StudentIdVerification> {
  const key = tokenKey();
  if (!key) return { status: "unavailable" };
  const check = checkStudentIdToken(token, key, now);
  if (check.status === "invalid") return { status: "invalid" };
  if (check.status === "expired") return { status: "expired", issuedAt: check.issuedAt };
  const data = collections(await getDatabase());
  const membership = await data.memberships.findOne({ _id: new ObjectId(check.membershipId), role: "student" });
  if (!membership || membership.status !== "APPROVED") return { status: "inactive" };
  const [institution, user] = await Promise.all([
    data.institutions.findOne({ _id: membership.institutionId }, { projection: { status: 1, registrationStatus: 1 } }),
    data.users.findOne({ _id: membership.userId }, { projection: { displayName: 1, avatarUrl: 1, status: 1 } }),
  ]);
  if (!institution || institution.status !== "ACTIVE" || institution.registrationStatus !== "APPROVED" || !user || user.status !== "ACTIVE") return { status: "inactive" };
  const card = await cardFor(membership, user.displayName, user.avatarUrl ?? null);
  return card ? { status: "valid", card, issuedAt: check.issuedAt } : { status: "inactive" };
}
