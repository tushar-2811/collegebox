import "server-only";

import { ObjectId } from "mongodb";
import type { AppUser } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db/mongodb";
import { collections } from "@/lib/db/models";

export type LabGroupClassKey = { programId: string; batchId: string; classId: string };
export type LabGroupClassOption = LabGroupClassKey & { value: string; label: string };
export type LabGroupRoster = {
  key: LabGroupClassKey;
  label: string;
  termId: string;
  termName: string;
  groups: { id: string; name: string; code: string }[];
  students: { userId: string; name: string; rollNumber: string; labGroupId: string | null }[];
};

export function encodeLabGroupKey(key: LabGroupClassKey) {
  return [key.programId, key.batchId, key.classId].join(".");
}

export function decodeLabGroupKey(value: string | null | undefined): LabGroupClassKey | null {
  const parts = (value ?? "").split(".");
  if (parts.length !== 3 || !parts.every((part) => ObjectId.isValid(part))) return null;
  const [programId, batchId, classId] = parts;
  return { programId, batchId, classId };
}

async function adminScope(user: AppUser) {
  if (user.role !== "admin" || !user.onboardingComplete || !user.activeInstitutionId) return null;
  return { data: collections(await getDatabase()), institutionId: new ObjectId(user.activeInstitutionId) };
}

// Every class of every active batch, in the batch's current semester.
export async function getLabGroupClassOptions(user: AppUser): Promise<LabGroupClassOption[]> {
  const scope = await adminScope(user);
  if (!scope) return [];
  const [programs, batches] = await Promise.all([
    scope.data.programs.find({ institutionId: scope.institutionId, status: "ACTIVE" }).sort({ name: 1 }).toArray(),
    scope.data.batches.find({ institutionId: scope.institutionId, status: "ACTIVE" }).sort({ startYear: -1 }).toArray(),
  ]);
  return batches.flatMap((batch) => {
    const program = programs.find((candidate) => candidate._id.equals(batch.programId));
    if (!program) return [];
    return program.domains.flatMap((domain) => domain.classes.map((classOption) => {
      const key = { programId: program._id.toString(), batchId: batch._id.toString(), classId: classOption._id.toString() };
      return { ...key, value: encodeLabGroupKey(key), label: `${program.name} · ${batch.label} · ${classOption.name}${classOption.labGroups?.length ? ` · ${classOption.labGroups.length} groups` : ""}` };
    }));
  });
}

export async function getLabGroupRoster(user: AppUser, key: LabGroupClassKey): Promise<LabGroupRoster | null> {
  const scope = await adminScope(user);
  if (!scope) return null;
  const { data, institutionId } = scope;
  const [program, batch] = await Promise.all([
    data.programs.findOne({ _id: new ObjectId(key.programId), institutionId, status: "ACTIVE" }),
    data.batches.findOne({ _id: new ObjectId(key.batchId), institutionId, programId: new ObjectId(key.programId), status: "ACTIVE" }),
  ]);
  const classOption = program?.domains.flatMap((domain) => domain.classes).find((candidate) => candidate._id.equals(new ObjectId(key.classId)));
  if (!program || !batch || !classOption) return null;
  const term = await data.academicTerms.findOne({ _id: batch.activeTermId, institutionId });
  const enrollments = await data.studentEnrollments.find({ institutionId, batchId: batch._id, termId: batch.activeTermId, classId: classOption._id, status: "APPROVED" }).toArray();
  const memberships = enrollments.length ? await data.memberships.find({ institutionId, role: "student", userId: { $in: enrollments.map((enrollment) => enrollment.userId) } }, { projection: { userId: 1, studentProfile: 1 } }).toArray() : [];
  const profiles = new Map(memberships.map((membership) => [membership.userId.toString(), membership.studentProfile]));
  const students = enrollments.map((enrollment) => ({
    userId: enrollment.userId.toString(),
    name: profiles.get(enrollment.userId.toString())?.fullName ?? "Student",
    rollNumber: profiles.get(enrollment.userId.toString())?.rollNumber ?? "",
    labGroupId: enrollment.labGroupId?.toString() ?? null,
  })).sort((first, second) => first.rollNumber.localeCompare(second.rollNumber, undefined, { numeric: true }));
  return {
    key,
    label: `${program.name} · ${batch.label} · ${classOption.name}`,
    termId: batch.activeTermId.toString(),
    termName: term?.name ?? "Current semester",
    groups: (classOption.labGroups ?? []).map((group) => ({ id: group._id.toString(), name: group.name, code: group.code })),
    students,
  };
}
