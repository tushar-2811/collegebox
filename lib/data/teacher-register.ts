import "server-only";

import { ObjectId, type Filter, type WithId } from "mongodb";
import type { AppUser } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db/mongodb";
import { collections, type AttendanceSessionDocument, type SessionType } from "@/lib/db/models";
import { sessionKindLabel } from "@/lib/domain/lab-groups";
import { finalizeExpiredSessions } from "@/lib/data/session-lifecycle";
import { buildClassSemesterReport, buildRegister, type ReportRecord, type ReportSession } from "@/lib/domain/class-reports";
import { institutionDayBoundary } from "@/lib/domain/reports";

export type ClassKey = { programId: string; batchId: string; termId: string; classId: string };
// A register covers one subject and class type; labs may also be limited to one lab group ("class" = whole class).
export type RegisterKey = ClassKey & { subjectId: string; sessionType: SessionType; labGroupId: string | null };
export type ReportOption<T> = { value: string; label: string; key: T };
// A class report choice with its parts named, for the Batch → Program → Semester → Class pickers.
export type ClassReportOption = ReportOption<ClassKey> & { batchLabel: string; programName: string; termName: string; className: string };

const classFields = ["programId", "batchId", "termId", "classId"] as const;

export function encodeKey(key: ClassKey | RegisterKey) {
  const base = classFields.map((field) => key[field]);
  return ("subjectId" in key ? [...base, key.subjectId, key.sessionType, key.labGroupId ?? "class"] : base).join(".");
}

export function decodeKey(value: string | null | undefined, withSubject: boolean): RegisterKey | ClassKey | null {
  const parts = (value ?? "").split(".");
  if (!withSubject) {
    if (parts.length !== 4 || !parts.every((part) => ObjectId.isValid(part))) return null;
    const [programId, batchId, termId, classId] = parts;
    return { programId, batchId, termId, classId };
  }
  if (parts.length !== 7) return null;
  const [programId, batchId, termId, classId, subjectId, sessionType, group] = parts;
  if (![programId, batchId, termId, classId, subjectId].every((part) => ObjectId.isValid(part)) || (sessionType !== "LECTURE" && sessionType !== "LAB")) return null;
  if (group !== "class" && (sessionType !== "LAB" || !ObjectId.isValid(group))) return null;
  return { programId, batchId, termId, classId, subjectId, sessionType, labGroupId: group === "class" ? null : group };
}

async function staffScope(user: AppUser) {
  if ((user.role !== "teacher" && user.role !== "admin") || !user.onboardingComplete || !user.activeInstitutionId) return null;
  const institutionId = new ObjectId(user.activeInstitutionId);
  const data = collections(await getDatabase());
  const membership = await data.memberships.findOne({ institutionId, userId: new ObjectId(user.id), role: user.role, status: "APPROVED" });
  if (!membership) return null;
  const institution = await data.institutions.findOne({ _id: institutionId, status: "ACTIVE", registrationStatus: "APPROVED" }, { projection: { name: 1, timezone: 1 } });
  return institution ? { data, institutionId, teacherId: new ObjectId(user.id), college: { name: institution.name, timezone: institution.timezone } } : null;
}

function classLabel(session: AttendanceSessionDocument) {
  return [session.programName, session.batchLabel, session.termName, session.className].join(" · ");
}

async function loadRecords(scope: NonNullable<Awaited<ReturnType<typeof staffScope>>>, sessions: WithId<AttendanceSessionDocument>[]) {
  const ids = sessions.map((session) => session._id);
  if (!ids.length) return [];
  const records = await scope.data.attendanceRecords.find({ institutionId: scope.institutionId, sessionId: { $in: ids } }, { projection: { sessionId: 1, studentId: 1, studentName: 1, rollNumber: 1, status: 1 } }).toArray();
  const missing = records.filter((record) => !record.studentName || !record.rollNumber).map((record) => record.studentId);
  const profiles = missing.length ? await scope.data.memberships.find({ institutionId: scope.institutionId, userId: { $in: missing } }, { projection: { userId: 1, studentProfile: 1 } }).toArray() : [];
  const profileMap = new Map(profiles.map((profile) => [profile.userId.toString(), profile.studentProfile]));
  return records.map((record): ReportRecord => ({
    sessionId: record.sessionId.toString(),
    studentId: record.studentId.toString(),
    studentName: record.studentName ?? profileMap.get(record.studentId.toString())?.fullName ?? "Student",
    rollNumber: record.rollNumber ?? profileMap.get(record.studentId.toString())?.rollNumber ?? "",
    status: record.status,
  }));
}

function toReportSessions(sessions: WithId<AttendanceSessionDocument>[]): ReportSession[] {
  return sessions.map((session) => ({ id: session._id.toString(), openedAt: session.openedAt, subjectId: session.subjectId?.toString() ?? null, subjectName: session.subjectName ?? null, subjectCode: session.subjectCode ?? null, teacherName: session.teacherName, sessionType: session.sessionType ?? "LECTURE", labGroupName: session.labGroupName ?? null }));
}

// Class + subject combinations from sessions this teacher conducted.
export async function getTeacherRegisterOptions(user: AppUser): Promise<ReportOption<RegisterKey>[]> {
  const scope = await staffScope(user);
  if (!scope || user.role !== "teacher") return [];
  const sessions = await scope.data.attendanceSessions.find({ institutionId: scope.institutionId, teacherId: scope.teacherId, state: "CLOSED", subjectId: { $exists: true } }).sort({ openedAt: -1 }).toArray();
  const options = new Map<string, ReportOption<RegisterKey>>();
  for (const session of sessions) {
    const sessionType = session.sessionType ?? "LECTURE";
    const key: RegisterKey = { programId: session.programId.toString(), batchId: session.batchId.toString(), termId: session.termId.toString(), classId: session.classId.toString(), subjectId: session.subjectId!.toString(), sessionType, labGroupId: sessionType === "LAB" ? session.labGroupId?.toString() ?? null : null };
    const value = encodeKey(key);
    if (!options.has(value)) options.set(value, { value, key, label: `${classLabel(session)} — ${session.subjectName} (${session.subjectCode}) · ${sessionKindLabel(session)}` });
  }
  return [...options.values()];
}

// Classes in the teacher's college with closed sessions by any teacher.
export async function getClassReportOptions(user: AppUser): Promise<ClassReportOption[]> {
  const scope = await staffScope(user);
  if (!scope) return [];
  const groups = await scope.data.attendanceSessions.aggregate<{ _id: Record<keyof ClassKey, ObjectId>; programName: string; batchLabel: string; termName: string; className: string; latest: Date }>([
    { $match: { institutionId: scope.institutionId, state: "CLOSED" } },
    { $group: { _id: { programId: "$programId", batchId: "$batchId", termId: "$termId", classId: "$classId" }, programName: { $first: "$programName" }, batchLabel: { $first: "$batchLabel" }, termName: { $first: "$termName" }, className: { $first: "$className" }, latest: { $max: "$openedAt" } } },
    { $sort: { latest: -1 } },
    { $limit: 300 },
  ]).toArray();
  return groups.map((group) => {
    const key = { programId: group._id.programId.toString(), batchId: group._id.batchId.toString(), termId: group._id.termId.toString(), classId: group._id.classId.toString() };
    return { value: encodeKey(key), key, label: [group.programName, group.batchLabel, group.termName, group.className].join(" · "), batchLabel: group.batchLabel, programName: group.programName, termName: group.termName, className: group.className };
  });
}

function classFilter(institutionId: ObjectId, key: ClassKey): Filter<AttendanceSessionDocument> {
  return { institutionId, programId: new ObjectId(key.programId), batchId: new ObjectId(key.batchId), termId: new ObjectId(key.termId), classId: new ObjectId(key.classId), state: "CLOSED" };
}

export async function getTeacherRegister(user: AppUser, key: RegisterKey, range: { from?: string; to?: string } = {}) {
  const scope = await staffScope(user);
  if (!scope || user.role !== "teacher") return null;
  await finalizeExpiredSessions({ institutionId: scope.institutionId, teacherId: scope.teacherId });
  const filter: Filter<AttendanceSessionDocument> = { ...classFilter(scope.institutionId, key), teacherId: scope.teacherId, subjectId: new ObjectId(key.subjectId) };
  // Lectures include sessions saved before types existed (no sessionType); labs match their group exactly.
  if (key.sessionType === "LAB") Object.assign(filter, { sessionType: "LAB", labGroupId: key.labGroupId ? new ObjectId(key.labGroupId) : null });
  else Object.assign(filter, { sessionType: { $in: ["LECTURE", null] } });
  if (range.from || range.to) {
    filter.openedAt = {};
    if (range.from) filter.openedAt.$gte = institutionDayBoundary(range.from, scope.college.timezone);
    if (range.to) filter.openedAt.$lt = institutionDayBoundary(range.to, scope.college.timezone, true);
  }
  const sessions = await scope.data.attendanceSessions.find(filter).sort({ openedAt: 1 }).limit(500).toArray();
  const register = buildRegister(toReportSessions(sessions), await loadRecords(scope, sessions));
  const first = sessions[0];
  return { ...register, college: scope.college, label: first ? classLabel(first) : "", subject: first ? `${first.subjectName} (${first.subjectCode}) · ${sessionKindLabel(first)}` : "", teacher: user.name };
}

export async function getClassSemesterReport(user: AppUser, key: ClassKey) {
  const scope = await staffScope(user);
  if (!scope) return null;
  await finalizeExpiredSessions({ institutionId: scope.institutionId });
  // Deliberately not scoped to the requesting teacher: class teachers and mentors see every subject of the class.
  const sessions = await scope.data.attendanceSessions.find(classFilter(scope.institutionId, key)).sort({ openedAt: 1 }).limit(5000).toArray();
  const report = buildClassSemesterReport(toReportSessions(sessions), await loadRecords(scope, sessions));
  return { ...report, college: scope.college, label: sessions[0] ? classLabel(sessions[0]) : "", institutionId: scope.institutionId, actorId: scope.teacherId };
}

export type RegularizableStudent = { id: string; name: string; rollNumber: string; records: { recordId: string; date: string; status: "ABSENT" | "PRESENT_UNVERIFIED" }[] };

// Absent or awaiting-review records in the teacher's own closed sessions for one register selection,
// limited to the batch's current semester (the window in which teachers may regularize).
export async function getRegularizableRecords(user: AppUser, key: RegisterKey) {
  const scope = await staffScope(user);
  if (!scope || user.role !== "teacher") return null;
  const batch = await scope.data.batches.findOne({ _id: new ObjectId(key.batchId), institutionId: scope.institutionId }, { projection: { activeTermId: 1 } });
  if (!batch || batch.activeTermId.toString() !== key.termId) return { currentSemester: false, students: [] as RegularizableStudent[] };
  const filter: Filter<AttendanceSessionDocument> = { ...classFilter(scope.institutionId, key), teacherId: scope.teacherId, subjectId: new ObjectId(key.subjectId) };
  if (key.sessionType === "LAB") Object.assign(filter, { sessionType: "LAB", labGroupId: key.labGroupId ? new ObjectId(key.labGroupId) : null });
  else Object.assign(filter, { sessionType: { $in: ["LECTURE", null] } });
  const sessions = await scope.data.attendanceSessions.find(filter).sort({ openedAt: 1 }).limit(500).toArray();
  const sessionMap = new Map(sessions.map((session) => [session._id.toString(), session]));
  const records = (await loadRecords(scope, sessions)).filter((record) => record.status === "ABSENT" || record.status === "PRESENT_UNVERIFIED");
  const ids = await scope.data.attendanceRecords.find({ institutionId: scope.institutionId, sessionId: { $in: sessions.map((session) => session._id) }, status: { $in: ["ABSENT", "PRESENT_UNVERIFIED"] } }, { projection: { _id: 1, sessionId: 1, studentId: 1 } }).toArray();
  const idFor = new Map(ids.map((record) => [`${record.sessionId}:${record.studentId}`, record._id.toString()]));
  const format = (date: Date) => date.toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "numeric", minute: "2-digit", timeZone: scope.college.timezone });
  const students = new Map<string, RegularizableStudent>();
  for (const record of records) {
    const recordId = idFor.get(`${record.sessionId}:${record.studentId}`);
    const session = sessionMap.get(record.sessionId);
    if (!recordId || !session) continue;
    const student = students.get(record.studentId) ?? { id: record.studentId, name: record.studentName, rollNumber: record.rollNumber, records: [] };
    student.records.push({ recordId, date: format(session.openedAt), status: record.status as "ABSENT" | "PRESENT_UNVERIFIED" });
    students.set(record.studentId, student);
  }
  return { currentSemester: true, students: [...students.values()].sort((first, second) => first.rollNumber.localeCompare(second.rollNumber, undefined, { numeric: true })) };
}
