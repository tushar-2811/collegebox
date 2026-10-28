import "server-only";

import { ObjectId } from "mongodb";
import type { AppUser } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db/mongodb";
import { collections, type SessionType } from "@/lib/db/models";
import { finalizeExpiredSessions } from "@/lib/data/session-lifecycle";
import { DEFAULT_MINIMUM_ATTENDANCE } from "@/lib/domain/attendance-buffer";
import { attendanceRate, countAttendance, emptyTotals, type AttendanceTotals } from "@/lib/domain/reports";
import { canRequestRegularization, type RegularizationState } from "@/lib/domain/regularization";
import type { AttendanceStatus } from "@/lib/domain/types";

export type StudentSemester = { id: string; name: string; sequenceNumber: number; current: boolean };
export type RequestableAbsence = { recordId: string; date: string; retry: boolean };
// requestable: absences in this subject and type that can still be regularized (current semester only).
export type SubjectAttendance = AttendanceTotals & { key: string; subjectId: string | null; subject: string; code: string; sessionType: SessionType; percentage: number | null; requestable: RequestableAbsence[]; pendingRequests: number };
export type StudentSemesterReport = {
  semester: StudentSemester;
  student: { name: string; rollNumber: string; program: string; batch: string; className: string };
  college: { name: string; timezone: string; minimumPercent: number };
  subjects: SubjectAttendance[];
  overall: AttendanceTotals & { percentage: number | null };
};

export const UNRECORDED_SUBJECT = "Subject not recorded";

// Groups one student's finalized records by subject. Pure so it can be unit-tested.
export function groupBySubject(entries: { status: AttendanceStatus; subjectId?: string | null; subjectName?: string | null; subjectCode?: string | null; sessionType?: SessionType | null }[]) {
  const groups = new Map<string, SubjectAttendance>();
  const overall = emptyTotals();
  for (const entry of entries) {
    // One row per subject and class type, so lectures and labs are counted separately.
    const sessionType = entry.sessionType ?? "LECTURE";
    const key = `${entry.subjectId ?? "none"}:${sessionType}`;
    const group = groups.get(key) ?? { key, subjectId: entry.subjectId ?? null, subject: entry.subjectName ?? UNRECORDED_SUBJECT, code: entry.subjectCode ?? "", sessionType, percentage: null, requestable: [], pendingRequests: 0, ...emptyTotals() };
    countAttendance(entry.status, group);
    countAttendance(entry.status, overall);
    groups.set(key, group);
  }
  const subjects = [...groups.values()]
    .filter((group) => group.total > 0)
    .map((group) => ({ ...group, percentage: attendanceRate(group) }))
    .sort((first, second) => {
      const unrecorded = Number(first.subjectId === null) - Number(second.subjectId === null);
      return unrecorded || first.subject.localeCompare(second.subject) || first.sessionType.localeCompare(second.sessionType);
    });
  return { subjects, overall: { ...overall, percentage: attendanceRate(overall) } };
}

export async function studentScope(user: AppUser) {
  if (user.role !== "student" || !user.activeInstitutionId) return null;
  const institutionId = new ObjectId(user.activeInstitutionId);
  const userId = new ObjectId(user.id);
  const data = collections(await getDatabase());
  const membership = await data.memberships.findOne({ institutionId, userId, role: "student", status: "APPROVED" });
  return membership?.studentProfile ? { data, institutionId, userId, profile: membership.studentProfile } : null;
}

// Semesters the student has been enrolled in (current and previous), newest first.
export async function getStudentSemesters(user: AppUser): Promise<StudentSemester[]> {
  const scope = await studentScope(user);
  if (!scope) return [];
  const { data, institutionId, userId, profile } = scope;
  const enrollments = await data.studentEnrollments.find({ institutionId, userId }, { projection: { termId: 1 } }).toArray();
  const termIds = [...new Set([...enrollments.map((enrollment) => enrollment.termId.toString()), profile.termId.toString()])].map((id) => new ObjectId(id));
  const terms = await data.academicTerms.find({ _id: { $in: termIds }, institutionId }).toArray();
  return terms
    .map((term) => ({ id: term._id.toString(), name: term.name, sequenceNumber: term.sequenceNumber, current: term._id.equals(profile.termId) }))
    .sort((first, second) => second.sequenceNumber - first.sequenceNumber);
}

export async function getStudentSemesterReport(user: AppUser, termId?: string | null): Promise<StudentSemesterReport | null> {
  const scope = await studentScope(user);
  if (!scope) return null;
  const { data, institutionId, userId, profile } = scope;
  const semesters = await getStudentSemesters(user);
  const semester = semesters.find((candidate) => candidate.id === termId) ?? (termId ? undefined : semesters.find((candidate) => candidate.current));
  if (!semester) return null;
  await finalizeExpiredSessions({ institutionId });
  const sessionTermId = new ObjectId(semester.id);
  const [records, institution, program, batch] = await Promise.all([
    data.attendanceRecords.aggregate<{ _id: ObjectId; status: AttendanceStatus; requests: { attempt: number; status: RegularizationState }[]; session: { subjectId?: ObjectId; subjectName?: string; subjectCode?: string; sessionType?: SessionType; className: string; batchLabel: string; programName: string; openedAt: Date; state: "OPEN" | "CLOSED" | "CANCELLED"; termId: ObjectId } }>([
      { $match: { institutionId, studentId: userId } },
      { $lookup: { from: "attendanceSessions", let: { sessionId: "$sessionId" }, pipeline: [{ $match: { institutionId, termId: sessionTermId, state: "CLOSED", $expr: { $eq: ["$_id", "$$sessionId"] } } }, { $project: { subjectId: 1, subjectName: 1, subjectCode: 1, sessionType: 1, className: 1, batchLabel: 1, programName: 1, openedAt: 1, state: 1, termId: 1 } }], as: "session" } },
      { $unwind: "$session" },
      { $lookup: { from: "regularizationRequests", let: { recordId: "$_id" }, pipeline: [{ $match: { institutionId, studentId: userId, $expr: { $eq: ["$recordId", "$$recordId"] } } }, { $project: { _id: 0, attempt: 1, status: 1 } }], as: "requests" } },
      { $project: { status: 1, session: 1, requests: 1 } },
    ]).toArray(),
    data.institutions.findOne({ _id: institutionId }, { projection: { name: 1, timezone: 1, minimumAttendancePercent: 1 } }),
    data.programs.findOne({ _id: profile.programId, institutionId }),
    data.batches.findOne({ _id: profile.batchId, institutionId }, { projection: { label: 1 } }),
  ]);
  // A past semester's class/batch comes from that semester's sessions; fall back to the current profile.
  const classOption = program?.domains.flatMap((domain) => domain.classes).find((candidate) => candidate._id.equals(profile.classId));
  const sample = records[0]?.session;
  const grouped = groupBySubject(records.map((record) => ({ status: record.status, subjectId: record.session.subjectId?.toString() ?? null, subjectName: record.session.subjectName ?? null, subjectCode: record.session.subjectCode ?? null, sessionType: record.session.sessionType ?? null })));
  // Absences the student can still ask to regularize, attached to their subject row.
  const timezone = institution?.timezone ?? "Asia/Kolkata";
  for (const record of [...records].sort((first, second) => first.session.openedAt.getTime() - second.session.openedAt.getTime())) {
    const row = grouped.subjects.find((subject) => subject.key === `${record.session.subjectId?.toString() ?? "none"}:${record.session.sessionType ?? "LECTURE"}`);
    if (!row) continue;
    if (record.requests.some((request) => request.status === "PENDING")) row.pendingRequests += 1;
    const eligibility = canRequestRegularization({ recordStatus: record.status, sessionState: record.session.state, sessionTermId: record.session.termId.toString(), currentTermId: profile.termId.toString(), previous: record.requests });
    if (eligibility.ok) row.requestable.push({ recordId: record._id.toString(), date: record.session.openedAt.toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "numeric", minute: "2-digit", timeZone: timezone }), retry: eligibility.attempt > 1 });
  }
  return {
    semester,
    student: { name: profile.fullName, rollNumber: profile.rollNumber, program: sample?.programName ?? program?.name ?? "", batch: sample?.batchLabel ?? batch?.label ?? "", className: sample?.className ?? classOption?.name ?? "" },
    college: { name: institution?.name ?? "", timezone: institution?.timezone ?? "Asia/Kolkata", minimumPercent: institution?.minimumAttendancePercent ?? DEFAULT_MINIMUM_ATTENDANCE },
    ...grouped,
  };
}
