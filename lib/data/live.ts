import "server-only";
import { dayRangeBounds, today, type DayRange } from "@/lib/domain/date-range";
import { finalizeExpiredSessions } from "@/lib/data/session-lifecycle";

import { ObjectId } from "mongodb";
import type { AppUser } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db/mongodb";
import { collections, type AttendanceRecordDocument, type AttendanceSessionDocument, type RegularizationRequestDocument, type SessionType } from "@/lib/db/models";
import { institutionDayBoundary } from "@/lib/domain/reports";
import { canRequestRegularization, type RegularizationState } from "@/lib/domain/regularization";
import type { AttendanceStatus } from "@/lib/domain/types";
import { explainStatus } from "@/lib/domain/status-explanation";
import { historyStatusCounts, historyStatusRecords, type HistoryStatus } from "@/lib/domain/history-filter";

export function initialsFor(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("") || "CB";
}

export async function getUserContext(user: AppUser) {
  const database = await getDatabase();
  const data = collections(database);
  const userId = new ObjectId(user.id);
  const institutionId = user.activeInstitutionId ? new ObjectId(user.activeInstitutionId) : null;
  const institution = institutionId ? await data.institutions.findOne({ _id: institutionId }) : null;

  if (user.role === "student") {
    const membership = institutionId ? await data.memberships.findOne({ institutionId, userId, role: "student", status: "APPROVED" }) : null;
    const profile = membership?.studentProfile;
    const [program, term] = await Promise.all([
      profile?.programId && institutionId ? data.programs.findOne({ _id: profile.programId, institutionId }) : null,
      profile?.termId && institutionId ? data.academicTerms.findOne({ _id: profile.termId, institutionId }) : null,
    ]);
    const domain = profile ? program?.domains.find((candidate) => candidate._id.equals(profile.domainId)) : null;
    const classOption = profile ? domain?.classes.find((candidate) => candidate._id.equals(profile.classId)) : null;
    return {
      institutionName: institution?.name ?? "College not assigned",
      detail: classOption?.name ?? "Student",
      context: [term?.name, domain?.name, classOption?.name].filter(Boolean).join(" · ") || "Student attendance",
      profile: profile ? {
        fullName: String(profile.fullName ?? user.name),
        rollNumber: String(profile.rollNumber ?? ""),
        college: String(institution?.name ?? ""),
        program: String(program?.name ?? ""),
        domain: String(domain?.name ?? ""),
        className: String(classOption?.name ?? ""),
        semester: String(term?.name ?? ""),
      } : null,
    };
  }

  const staffMembership = institutionId ? await data.memberships.findOne({ institutionId, userId, role: user.role, status: "APPROVED" }) : null;
  const staffProfile = staffMembership?.staffProfile;
  return {
    institutionName: institution?.name ?? "Institution not assigned",
    detail: staffProfile?.designation ?? (user.role === "admin" ? "College administrator" : institution?.name ?? "Teacher"),
    context: institution?.name ?? (user.role === "admin" ? "College administration" : "Teaching catalog"),
    profile: staffProfile ? {
      fullName: staffProfile.fullName,
      designation: staffProfile.designation,
      employeeId: staffProfile.employeeId,
      phoneNumber: staffProfile.phoneNumber,
    } : null,
  };
}

export function shellUser(user: AppUser, detail: string) {
  return { name: user.name, detail, initials: initialsFor(user.name) };
}

export type LiveAttendanceRow = {
  id: string;
  date: string;
  programName: string;
  termName: string;
  className: string;
  classCode: string;
  subjectName: string | null;
  sessionType: SessionType;
  labGroupName: string | null;
  status: AttendanceStatus;
  time: string;
  verificationReason: string | null;
  regularized: boolean;
  regularization: { status: RegularizationState; attempt: number; decisionNote: string | null } | null;
  canRequestRegularization: boolean;
  // Why the class has this status, in one plain sentence (lib/domain/status-explanation.ts).
  explanation: string | null;
};

// The optional filters narrow the listed rows: status (History's Present / Absent / Awaiting review) and termId (one
// semester's closed classes, the same set the home tiles count).
export async function getStudentAttendance(user: AppUser, page = 1, range: DayRange = { from: null, to: null }, subjectId: string | null = null, { status = null, termId = null }: { status?: HistoryStatus | null; termId?: string | null } = {}) {
  if (user.activeInstitutionId) await finalizeExpiredSessions({ institutionId: new ObjectId(user.activeInstitutionId) });
  const database = await getDatabase();
  if (!user.activeInstitutionId) return { rows: [], total: 0, present: 0, absent: 0, unverified: 0, overall: null, classes: [], subjects: [], rowTotal: 0, statusCounts: historyStatusCounts([]), timezone: "Asia/Kolkata" };
  const userId = new ObjectId(user.id);
  const institutionId = new ObjectId(user.activeInstitutionId);
  const data = collections(database);
  const [institution, membership] = await Promise.all([
    data.institutions.findOne({ _id: institutionId }),
    data.memberships.findOne({ institutionId, userId, role: "student", status: "APPROVED" }, { projection: { "studentProfile.termId": 1 } }),
  ]);
  const timezone = institution?.timezone ?? "Asia/Kolkata";
  const currentTermId = membership?.studentProfile?.termId?.toString() ?? null;
  const sums = {
    // Same rule as lib/domain/reports.ts: awaiting-review counts as absent; open unmarked sessions are ignored.
    total: { $sum: { $cond: [{ $ne: ["$status", "NOT_MARKED"] }, 1, 0] } },
    present: { $sum: { $cond: [{ $in: ["$status", ["PRESENT_VERIFIED", "PRESENT_MANUAL"]] }, 1, 0] } },
    absent: { $sum: { $cond: [{ $in: ["$status", ["ABSENT", "PRESENT_UNVERIFIED"]] }, 1, 0] } },
    unverified: { $sum: { $cond: [{ $eq: ["$status", "PRESENT_UNVERIFIED"] }, 1, 0] } },
  };
  type Counts = { total: number; present: number; absent: number; unverified: number };
  type ClassGroup = Counts & { _id: { termId: ObjectId; classId: ObjectId; batchId: ObjectId; subjectId?: ObjectId | null }; code: string; name: string; subjectName?: string | null; programName: string; termName: string };
  type JoinedRecord = AttendanceRecordDocument & { _id: ObjectId; session?: AttendanceSessionDocument; requests: Pick<RegularizationRequestDocument, "attempt" | "status" | "decisionNote">[] };
  // The date and subject filters narrow the listed rows only; the summary and per-class totals always cover everything.
  const bounds = dayRangeBounds(range, timezone);
  const subject = subjectId && ObjectId.isValid(subjectId) ? new ObjectId(subjectId) : null;
  const term = termId && ObjectId.isValid(termId) ? new ObjectId(termId) : null;
  const scopeMatch = { ...(bounds ? { "session.openedAt": bounds } : {}), ...(subject ? { "session.subjectId": subject } : {}), ...(term ? { "session.termId": term, "session.state": "CLOSED" } : {}) };
  const rowMatch = { ...scopeMatch, ...(status ? { status: { $in: historyStatusRecords[status] } } : {}) };
  const rowFilter = Object.keys(rowMatch).length ? [{ $match: rowMatch }] : [];
  const scopeFilter = Object.keys(scopeMatch).length ? [{ $match: scopeMatch }] : [];
  const results = await data.attendanceRecords.aggregate<{ summary: Counts[]; classes: ClassGroup[]; subjects: { _id: ObjectId; name: string; termName: string }[]; rows: JoinedRecord[]; rowTotal: { n: number }[]; byStatus: { _id: AttendanceStatus; n: number }[] }>([
    { $match: { institutionId, studentId: userId } },
    { $lookup: { from: "attendanceSessions", let: { sessionId: "$sessionId" }, pipeline: [{ $match: { institutionId, $expr: { $eq: ["$_id", "$$sessionId"] } } }], as: "session" } },
    { $unwind: { path: "$session", preserveNullAndEmptyArrays: true } },
    { $facet: {
      summary: [{ $group: { _id: null, ...sums } }],
      classes: [{ $match: { "session.classId": { $exists: true } } }, { $group: { _id: { termId: "$session.termId", classId: "$session.classId", batchId: "$session.batchId", subjectId: "$session.subjectId" }, ...sums, code: { $first: "$session.classCode" }, name: { $first: "$session.className" }, subjectName: { $first: "$session.subjectName" }, programName: { $first: "$session.programName" }, termName: { $first: "$session.termName" } } }],
      // Every subject the student has a class in, for the subject filter.
      subjects: [{ $match: { "session.subjectId": { $type: "objectId" } } }, { $sort: { "session.openedAt": -1 } }, { $group: { _id: "$session.subjectId", name: { $first: "$session.subjectName" }, termName: { $first: "$session.termName" } } }],
      rowTotal: [...rowFilter, { $count: "n" }],
      // Counts for each status chip within the other filters (open, unmarked classes aren't counted).
      byStatus: [...scopeFilter, { $match: { status: { $ne: "NOT_MARKED" } } }, { $group: { _id: "$status", n: { $sum: 1 } } }],
      rows: [
        ...rowFilter,
        { $sort: { "session.openedAt": -1, _id: -1 } }, { $skip: (Math.max(1, page) - 1) * 50 }, { $limit: 50 },
        { $lookup: { from: "regularizationRequests", let: { recordId: "$_id" }, pipeline: [{ $match: { institutionId, studentId: userId, $expr: { $eq: ["$recordId", "$$recordId"] } } }, { $sort: { attempt: 1 } }, { $project: { _id: 0, attempt: 1, status: 1, decisionNote: 1 } }], as: "requests" } },
      ],
    } },
  ], { allowDiskUse: true, maxTimeMS: 30_000 }).toArray();
  const result = results[0];
  const records = result?.rows ?? [];

  const rows: LiveAttendanceRow[] = records.map((record) => {
    const session = record.session;
    const timestamp = session?.openedAt ?? record.createdAt;
    const latest = record.requests.at(-1);
    return {
      id: record._id.toString(),
      date: timestamp.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: timezone }),
      programName: String(session?.programName ?? "Program"),
      termName: String(session?.termName ?? "Semester"),
      className: String(session?.className ?? "Class"),
      classCode: String(session?.classCode ?? ""),
      subjectName: session?.subjectName ?? null,
      sessionType: session?.sessionType ?? "LECTURE",
      labGroupName: session?.labGroupName ?? null,
      status: record.status as AttendanceStatus,
      time: record.checkedInAt instanceof Date ? record.checkedInAt.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: timezone }) : "—",
      verificationReason: typeof record.reason === "string" ? record.reason : null,
      regularized: record.regularizedAt instanceof Date,
      regularization: latest ? { status: latest.status, attempt: latest.attempt, decisionNote: latest.decisionNote ?? null } : null,
      explanation: explainStatus({ status: record.status as AttendanceStatus, reason: typeof record.reason === "string" ? record.reason : null, distanceMetres: typeof record.distanceMetres === "number" ? record.distanceMetres : null, manual: session?.locationMode === "MANUAL", regularizedBy: record.regularizedBy ?? null, regularization: latest ? { status: latest.status } : null }),
      canRequestRegularization: Boolean(session) && canRequestRegularization({ recordStatus: record.status, sessionState: session!.state, sessionTermId: session!.termId.toString(), currentTermId, previous: record.requests }).ok,
    };
  });

  const { total, present, unverified, absent } = result?.summary[0] ?? { total: 0, present: 0, unverified: 0, absent: 0 };
  const resolved = present + absent;
  const overall = resolved === 0 ? null : (present / resolved) * 100;

  const classes = (result?.classes ?? []).map((group) => ({ id: [group._id.termId, group._id.classId, group._id.batchId, group._id.subjectId ?? "none"].join(":"), code: group.code, name: group.subjectName ?? group.name, detail: [group.subjectName ? group.name : null, group.programName, group.termName].filter(Boolean).join(" · "), present: group.present, absent: group.absent, unverified: group.unverified }));
  // Two subjects can share a name across semesters; the semester tells them apart.
  const subjectRows = (result?.subjects ?? []).map((group) => ({ id: group._id.toString(), name: group.name || "Subject", termName: group.termName }));
  const subjects = subjectRows
    .map((option) => ({ id: option.id, name: subjectRows.filter((other) => other.name === option.name).length > 1 ? `${option.name} · ${option.termName}` : option.name }))
    .sort((first, second) => first.name.localeCompare(second.name));
  return { rows, total, present, absent, unverified, overall, classes, subjects, rowTotal: result?.rowTotal[0]?.n ?? 0, statusCounts: historyStatusCounts(result?.byStatus ?? []), timezone };
}

// The teacher's own sessions, newest first, optionally limited to a date range (college timezone), with the
// matching count for paging.
export async function getTeacherSessionList(user: AppUser, page = 1, range: DayRange = { from: null, to: null }) {
  if (!user.activeInstitutionId) return { sessions: [], total: 0, timezone: "Asia/Kolkata" };
  const institutionId = new ObjectId(user.activeInstitutionId);
  await finalizeExpiredSessions({ institutionId, teacherId: new ObjectId(user.id) });
  const data = collections(await getDatabase());
  const timezone = (await data.institutions.findOne({ _id: institutionId }, { projection: { timezone: 1 } }))?.timezone ?? "Asia/Kolkata";
  const bounds = dayRangeBounds(range, timezone);
  const filter = { institutionId, teacherId: new ObjectId(user.id), ...(bounds ? { openedAt: bounds } : {}) };
  const [sessions, total] = await Promise.all([
    data.attendanceSessions.find(filter).sort({ openedAt: -1 }).skip((Math.max(1, page) - 1) * 50).limit(50).toArray(),
    data.attendanceSessions.countDocuments(filter),
  ]);
  return { sessions, total, timezone };
}

// The teacher's sessions opened today (in the college's timezone), oldest first, with how many students were present.
export type TodaySession = { id: string; time: string; title: string; className: string; sessionType: "LECTURE" | "LAB"; labGroupName: string | null; state: "OPEN" | "CLOSED" | "CANCELLED"; present: number; total: number };

export async function getTeacherToday(user: AppUser): Promise<TodaySession[]> {
  if (!user.activeInstitutionId) return [];
  const institutionId = new ObjectId(user.activeInstitutionId);
  const data = collections(await getDatabase());
  const timezone = (await data.institutions.findOne({ _id: institutionId }, { projection: { timezone: 1 } }))?.timezone ?? "Asia/Kolkata";
  const day = today(timezone);
  const sessions = await data.attendanceSessions.aggregate<AttendanceSessionDocument & { _id: ObjectId; present: number; total: number }>([
    { $match: { institutionId, teacherId: new ObjectId(user.id), state: { $ne: "CANCELLED" }, openedAt: dayRangeBounds({ from: day, to: day }, timezone)! } },
    { $sort: { openedAt: 1 } },
    { $limit: 20 },
    { $lookup: { from: "attendanceRecords", let: { sessionId: "$_id" }, pipeline: [{ $match: { institutionId, $expr: { $eq: ["$sessionId", "$$sessionId"] } } }, { $group: { _id: null, total: { $sum: 1 }, present: { $sum: { $cond: [{ $in: ["$status", ["PRESENT_VERIFIED", "PRESENT_MANUAL"]] }, 1, 0] } } } }], as: "counts" } },
    { $set: { present: { $ifNull: [{ $arrayElemAt: ["$counts.present", 0] }, 0] }, total: { $ifNull: [{ $arrayElemAt: ["$counts.total", 0] }, 0] } } },
    { $project: { counts: 0 } },
  ], { maxTimeMS: 10_000 }).toArray();
  return sessions.map((session) => ({ id: session._id.toString(), time: session.openedAt.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: timezone }), title: session.subjectName ?? session.className, className: session.className, sessionType: session.sessionType ?? "LECTURE", labGroupName: session.labGroupName ?? null, state: session.state, present: session.present, total: session.total }));
}

export async function getTeacherSessionCounts(user: AppUser) {
  const empty = { total: 0, open: 0, closed: 0, review: 0 };
  if (!user.activeInstitutionId) return empty;
  const institutionId = new ObjectId(user.activeInstitutionId);
  const teacherId = new ObjectId(user.id);
  await finalizeExpiredSessions({ institutionId, teacherId });
  const results = await collections(await getDatabase()).attendanceSessions.aggregate<typeof empty>([
    { $match: { institutionId, teacherId } },
    { $lookup: { from: "attendanceRecords", let: { sessionId: "$_id" }, pipeline: [{ $match: { institutionId, status: "PRESENT_UNVERIFIED", $expr: { $eq: ["$sessionId", "$$sessionId"] } } }, { $count: "total" }], as: "review" } },
    { $group: { _id: null, total: { $sum: 1 }, open: { $sum: { $cond: [{ $eq: ["$state", "OPEN"] }, 1, 0] } }, closed: { $sum: { $cond: [{ $eq: ["$state", "CLOSED"] }, 1, 0] } }, review: { $sum: { $ifNull: [{ $arrayElemAt: ["$review.total", 0] }, 0] } } } },
  ], { maxTimeMS: 30_000 }).toArray();
  return results[0] ?? empty;
}

export type TeacherClassOption = {
  programId: string;
  programName: string;
  batchId: string;
  batchLabel: string;
  termId: string;
  termName: string;
  domainId: string;
  domainName: string;
  classId: string;
  className: string;
  classCode: string;
  labGroups: { id: string; name: string }[];
  // Approved students of this class and semester who have no lab group yet (left off group labs).
  studentsWithoutGroup: number;
};

export type SubjectOption = { id: string; name: string; code: string };

// The class, subject and type of a teacher's recent sessions (newest first, one per combination), so the Start screen
// can offer them as one-tap choices. The page maps each onto the class's current semester.
export type RecentClassChoice = { programId: string; batchId: string; classId: string; subjectId: string; sessionType: "LECTURE" | "LAB"; labGroupId: string | null };

export async function getTeacherRecentClasses(user: AppUser, limit = 6): Promise<RecentClassChoice[]> {
  if (!user.activeInstitutionId) return [];
  const recent = await collections(await getDatabase()).attendanceSessions.aggregate<{ _id: { programId: ObjectId; batchId: ObjectId; classId: ObjectId; subjectId: ObjectId; sessionType?: "LECTURE" | "LAB"; labGroupId?: ObjectId | null } }>([
    { $match: { institutionId: new ObjectId(user.activeInstitutionId), teacherId: new ObjectId(user.id), state: { $ne: "CANCELLED" }, subjectId: { $type: "objectId" } } },
    { $sort: { openedAt: -1 } },
    { $limit: 200 },
    { $group: { _id: { programId: "$programId", batchId: "$batchId", classId: "$classId", subjectId: "$subjectId", sessionType: "$sessionType", labGroupId: "$labGroupId" }, last: { $max: "$openedAt" } } },
    { $sort: { last: -1 } },
    { $limit: limit },
  ], { maxTimeMS: 10_000 }).toArray();
  return recent.map(({ _id }) => ({ programId: _id.programId.toString(), batchId: _id.batchId.toString(), classId: _id.classId.toString(), subjectId: _id.subjectId.toString(), sessionType: _id.sessionType ?? "LECTURE", labGroupId: _id.labGroupId?.toString() ?? null }));
}

// Active subjects grouped by program; teachers choose one when starting a session.
export async function getProgramSubjects(user: AppUser): Promise<Record<string, SubjectOption[]>> {
  if (!user.activeInstitutionId) return {};
  const subjects = await collections(await getDatabase()).subjects
    .find({ institutionId: new ObjectId(user.activeInstitutionId), status: "ACTIVE" }, { projection: { programId: 1, name: 1, code: 1 } })
    .sort({ name: 1 })
    .toArray();
  const byProgram: Record<string, SubjectOption[]> = {};
  for (const subject of subjects) (byProgram[subject.programId.toString()] ??= []).push({ id: subject._id.toString(), name: subject.name, code: subject.code });
  return byProgram;
}

export async function getTeacherClassOptions(user: AppUser): Promise<TeacherClassOption[]> {
  const database = await getDatabase();
  if (!user.activeInstitutionId) return [];
  const institutionId = new ObjectId(user.activeInstitutionId);
  const data = collections(database);
  const [programs, batches] = await Promise.all([
    data.programs.find({ institutionId, status: "ACTIVE" }).sort({ name: 1 }).toArray(),
    data.batches.find({ institutionId, status: "ACTIVE" }).sort({ startYear: -1 }).toArray(),
  ]);
  const programMap = new Map(programs.map((program) => [program._id.toString(), program]));
  const termIds = batches.map((batch) => batch.activeTermId);
  const terms = termIds.length
    ? await data.academicTerms.find({ _id: { $in: termIds }, institutionId, status: "ACTIVE" }).toArray()
    : [];
  const termMap = new Map(terms.map((term) => [term._id.toString(), term]));
  const ungrouped = termIds.length ? await data.studentEnrollments.aggregate<{ _id: { batchId: ObjectId; termId: ObjectId; classId: ObjectId }; count: number }>([
    { $match: { institutionId, termId: { $in: termIds }, status: "APPROVED", $or: [{ labGroupId: null }, { labGroupId: { $exists: false } }] } },
    { $group: { _id: { batchId: "$batchId", termId: "$termId", classId: "$classId" }, count: { $sum: 1 } } },
  ]).toArray() : [];
  const ungroupedMap = new Map(ungrouped.map((group) => [`${group._id.batchId}:${group._id.termId}:${group._id.classId}`, group.count]));
  return batches.flatMap((batch) => {
    const program = programMap.get(batch.programId.toString());
    const term = termMap.get(batch.activeTermId.toString());
    if (!program || !term || !term.programId.equals(program._id)) return [];
    return program.domains.flatMap((domain) => domain.classes.map((classOption) => ({
      programId: program._id.toString(),
      programName: program.name,
      batchId: batch._id.toString(),
      batchLabel: batch.label,
      termId: term._id.toString(),
      termName: term.name,
      domainId: domain._id.toString(),
      domainName: domain.name,
      classId: classOption._id.toString(),
      className: classOption.name,
      classCode: classOption.code,
      labGroups: (classOption.labGroups ?? []).map((group) => ({ id: group._id.toString(), name: group.name })),
      studentsWithoutGroup: ungroupedMap.get(`${batch._id}:${term._id}:${classOption._id}`) ?? 0,
    })));
  });
}

export async function getAdminCounts(user: AppUser) {
  if (!user.activeInstitutionId) return { students: 0, teachers: 0, subjects: 0, sessionsToday: 0 };
  await finalizeExpiredSessions({ institutionId: new ObjectId(user.activeInstitutionId) });
  const database = await getDatabase();
  const data = collections(database);
  const institutionId = new ObjectId(user.activeInstitutionId);
  const institution = await data.institutions.findOne({ _id: institutionId });
  const timezone = institution?.timezone ?? "Asia/Kolkata";
  const dateParts = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const calendar = Object.fromEntries(dateParts.map((part) => [part.type, part.value]));
  const start = institutionDayBoundary(`${calendar.year}-${calendar.month}-${calendar.day}`, timezone);
  const [students, teachers, subjects, sessionsToday] = await Promise.all([
    data.memberships.countDocuments({ institutionId, role: "student", status: "APPROVED" }),
    data.memberships.countDocuments({ institutionId, role: "teacher", status: "APPROVED" }),
    data.subjects.countDocuments({ institutionId, status: "ACTIVE" }),
    data.attendanceSessions.countDocuments({ institutionId, openedAt: { $gte: start } }),
  ]);
  return { students, teachers, subjects, sessionsToday };
}
