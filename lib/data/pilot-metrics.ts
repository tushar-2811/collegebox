import "server-only";

import { ObjectId, type Document } from "mongodb";
import type { CollegeBoxCollections } from "@/lib/db/models";

// The CollegeBox operator's view of the pilot: for each college, whether people are actually using it (installs,
// notifications, sessions run, check-ins) and how well it works (how many check-ins verify by themselves, how long a
// check-in takes, what is waiting for teachers). Everything is counted from the records, over the last `days` days.

export type PilotTotals = {
  students: number;
  teachers: number;
  // By each student's most recently used device.
  studentsOnApp: number;
  installed: number;
  notificationsOn: number;
  activeStudents: number;
  sessions: number;
  manualSessions: number;
  deletedSessions: number;
  activeTeachers: number;
  // Attendance records of sessions in the window.
  records: number;
  present: number;
  checkIns: number;
  verified: number;
  waitingReview: number;
  medianCheckInSeconds: number | null;
  lastSessionAt: Date | null;
  errors: number;
};

export type CollegePilotRow = PilotTotals & { id: string; name: string; timezone: string };

const PRESENT = ["PRESENT_VERIFIED", "PRESENT_MANUAL"];
const empty = (): PilotTotals => ({ students: 0, teachers: 0, studentsOnApp: 0, installed: 0, notificationsOn: 0, activeStudents: 0, sessions: 0, manualSessions: 0, deletedSessions: 0, activeTeachers: 0, records: 0, present: 0, checkIns: 0, verified: 0, waitingReview: 0, medianCheckInSeconds: null, lastSessionAt: null, errors: 0 });

// Each pipeline groups by college; `match` narrows it to one college for the college page.
async function collegeTotals(data: CollegeBoxCollections, since: Date, match: Document = {}) {
  const [members, devices, sessions, records, timing, deleted, errors] = await Promise.all([
    data.memberships.aggregate<{ _id: { institutionId: ObjectId; role: string }; count: number }>([
      { $match: { ...match, status: "APPROVED", role: { $in: ["student", "teacher"] } } },
      { $group: { _id: { institutionId: "$institutionId", role: "$role" }, count: { $sum: 1 } } },
    ]).toArray(),
    data.userDevices.aggregate<{ _id: ObjectId; studentsOnApp: number; installed: number; notificationsOn: number; activeStudents: number }>([
      { $match: { ...match, role: "student" } },
      { $sort: { lastSeenAt: -1 } },
      { $group: { _id: { institutionId: "$institutionId", userId: "$userId" }, installed: { $first: "$installed" }, reachable: { $max: { $cond: [{ $eq: [{ $type: "$push.endpoint" }, "string"] }, 1, 0] } }, lastSeenAt: { $max: "$lastSeenAt" } } },
      { $group: { _id: "$_id.institutionId", studentsOnApp: { $sum: 1 }, installed: { $sum: { $cond: ["$installed", 1, 0] } }, notificationsOn: { $sum: "$reachable" }, activeStudents: { $sum: { $cond: [{ $gte: ["$lastSeenAt", since] }, 1, 0] } } } },
    ]).toArray(),
    data.attendanceSessions.aggregate<{ _id: ObjectId; sessions: number; manualSessions: number; teachers: ObjectId[]; lastSessionAt: Date }>([
      { $match: { ...match, openedAt: { $gte: since }, state: { $ne: "CANCELLED" } } },
      { $group: { _id: "$institutionId", sessions: { $sum: 1 }, manualSessions: { $sum: { $cond: [{ $eq: ["$locationMode", "MANUAL"] }, 1, 0] } }, teachers: { $addToSet: "$teacherId" }, lastSessionAt: { $max: "$openedAt" } } },
    ]).toArray(),
    // Records are created when their session opens, so their createdAt places them in the window.
    data.attendanceRecords.aggregate<{ _id: ObjectId; records: number; present: number; checkIns: number; verified: number; waitingReview: number }>([
      { $match: { ...match, createdAt: { $gte: since } } },
      { $group: {
        _id: "$institutionId",
        records: { $sum: 1 },
        present: { $sum: { $cond: [{ $in: ["$status", PRESENT] }, 1, 0] } },
        checkIns: { $sum: { $cond: [{ $eq: [{ $type: "$checkedInAt" }, "date"] }, 1, 0] } },
        verified: { $sum: { $cond: [{ $eq: ["$status", "PRESENT_VERIFIED"] }, 1, 0] } },
        waitingReview: { $sum: { $cond: [{ $eq: ["$status", "PRESENT_UNVERIFIED"] }, 1, 0] } },
      } },
    ]).toArray(),
    // From the teacher opening attendance to each student's check-in.
    data.attendanceSessions.aggregate<{ _id: ObjectId; median: number | null }>([
      { $match: { ...match, openedAt: { $gte: since }, locationMode: { $ne: "MANUAL" } } },
      { $lookup: { from: "attendanceRecords", localField: "_id", foreignField: "sessionId", pipeline: [{ $match: { checkedInAt: { $type: "date" } } }, { $project: { checkedInAt: 1 } }], as: "checkIns" } },
      { $unwind: "$checkIns" },
      { $group: { _id: "$institutionId", median: { $median: { input: { $divide: [{ $subtract: ["$checkIns.checkedInAt", "$openedAt"] }, 1000] }, method: "approximate" } } } },
    ]).toArray(),
    data.auditEvents.aggregate<{ _id: ObjectId; count: number }>([
      { $match: { ...match, action: "ATTENDANCE_SESSION_DELETED", createdAt: { $gte: since } } },
      { $group: { _id: "$institutionId", count: { $sum: 1 } } },
    ]).toArray(),
    data.errorEvents.aggregate<{ _id: ObjectId; count: number }>([
      { $match: { ...match, institutionId: match.institutionId ?? { $type: "objectId" }, lastAt: { $gte: since } } },
      { $group: { _id: "$institutionId", count: { $sum: "$count" } } },
    ]).toArray(),
  ]);

  const totals = new Map<string, PilotTotals>();
  const of = (id: ObjectId) => { const key = id.toString(); if (!totals.has(key)) totals.set(key, empty()); return totals.get(key)!; };
  for (const row of members) { const total = of(row._id.institutionId); if (row._id.role === "student") total.students = row.count; else total.teachers = row.count; }
  for (const row of devices) Object.assign(of(row._id), { studentsOnApp: row.studentsOnApp, installed: row.installed, notificationsOn: row.notificationsOn, activeStudents: row.activeStudents });
  for (const row of sessions) Object.assign(of(row._id), { sessions: row.sessions, manualSessions: row.manualSessions, activeTeachers: row.teachers.length, lastSessionAt: row.lastSessionAt });
  for (const row of records) Object.assign(of(row._id), { records: row.records, present: row.present, checkIns: row.checkIns, verified: row.verified, waitingReview: row.waitingReview });
  for (const row of timing) of(row._id).medianCheckInSeconds = row.median == null ? null : Math.round(row.median);
  for (const row of deleted) of(row._id).deletedSessions = row.count;
  for (const row of errors) of(row._id).errors = row.count;
  return totals;
}

// A date as YYYY-MM-DD in a time zone (the counters' day).
function dayIn(date: Date, timezone: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

export function windowStart(days: number, now = new Date()) {
  return new Date(now.getTime() - days * 86_400_000);
}

// Every approved college, busiest first.
export async function pilotOverview(data: CollegeBoxCollections, days: number): Promise<CollegePilotRow[]> {
  const since = windowStart(days);
  const [colleges, totals] = await Promise.all([
    data.institutions.find({ registrationStatus: "APPROVED" }, { projection: { name: 1, timezone: 1 } }).toArray(),
    collegeTotals(data, since),
  ]);
  return colleges
    .map((college) => ({ id: college._id.toString(), name: college.name, timezone: college.timezone, ...(totals.get(college._id.toString()) ?? empty()) }))
    .sort((a, b) => b.sessions - a.sessions || b.students - a.students || a.name.localeCompare(b.name));
}

export type PilotDay = { day: string; sessions: number; checkIns: number };
export type PilotClass = { key: string; label: string; invited: number; students: number; onApp: number; installed: number; notificationsOn: number; checkedInStudents: number; sessions: number; records: number; present: number; checkIns: number; verified: number };
export type PilotTeacher = { id: string; name: string; sessions: number; totalSessions: number; manualSessions: number; lastSessionAt: Date | null; waitingReview: number; device: "android" | "ios" | "desktop" | "other" | null; installed: boolean; lastSeenAt: Date | null };
// One step of a role's journey from invitation to taking attendance; `of` is the step it is measured against.
export type FunnelStep = { key: string; label: string; count: number; of: number | null; base?: string; hint?: string };
export type RoleFunnel = { steps: FunnelStep[]; devices: { android: number; ios: number; desktop: number; other: number } };
export type CollegeSetup = {
  admins: number;
  programs: number;
  classes: number;
  subjects: number;
  batches: number;
  invitations: { role: "student" | "teacher" | "admin"; waiting: number; expired: number; accepted: number; revoked: number }[];
  pendingApproval: number;
  inactiveMembers: number;
  emails: { sent: number; failed: number; queued: number };
};
// A count of something that went wrong or was declined in the period, by reason.
export type PilotProblem = { event: string; reason: string | null; role: string | null; count: number };
export type CollegePilotDetail = { college: CollegePilotRow; days: PilotDay[]; classes: PilotClass[]; teachers: PilotTeacher[]; teacherFunnel: RoleFunnel; studentFunnel: RoleFunnel; setup: CollegeSetup; problems: PilotProblem[] };

// One college in detail: day by day, class by class and teacher by teacher.
export async function collegePilotDetail(data: CollegeBoxCollections, institutionId: ObjectId, days: number): Promise<CollegePilotDetail | null> {
  const college = await data.institutions.findOne({ _id: institutionId }, { projection: { name: 1, timezone: 1 } });
  if (!college) return null;
  const since = windowStart(days);
  const timezone = college.timezone || "Asia/Kolkata";
  const match = { institutionId };
  const now = new Date();
  const [totals, perDay, checkInsPerDay, sessionClasses, students, devices, programs, teacherSessions, teacherReview, teacherMembers, invites, classInvites, classCheckIns, memberStates, allDevices, teachersEver, studentsCheckedIn, emails, subjects, batches, opened, profiles, milestones, locatedStudents, locatedTeachers, counters] = await Promise.all([
    collegeTotals(data, since, match),
    data.attendanceSessions.aggregate<{ _id: string; sessions: number }>([
      { $match: { institutionId, openedAt: { $gte: since }, state: { $ne: "CANCELLED" } } },
      { $group: { _id: { $dateToString: { date: "$openedAt", format: "%Y-%m-%d", timezone } }, sessions: { $sum: 1 } } },
    ]).toArray(),
    data.attendanceRecords.aggregate<{ _id: string; checkIns: number }>([
      { $match: { institutionId, checkedInAt: { $gte: since } } },
      { $group: { _id: { $dateToString: { date: "$checkedInAt", format: "%Y-%m-%d", timezone } }, checkIns: { $sum: 1 } } },
    ]).toArray(),
    data.attendanceSessions.aggregate<{ _id: { batchId: ObjectId; classId: ObjectId }; label: string; sessions: number; records: number; present: number; checkIns: number; verified: number }>([
      { $match: { institutionId, openedAt: { $gte: since }, state: { $ne: "CANCELLED" } } },
      { $lookup: { from: "attendanceRecords", localField: "_id", foreignField: "sessionId", pipeline: [{ $project: { status: 1, checkedInAt: 1 } }], as: "records" } },
      { $group: {
        _id: { batchId: "$batchId", classId: "$classId" },
        label: { $first: { $concat: ["$className", " · ", "$batchLabel"] } },
        sessions: { $sum: 1 },
        records: { $sum: { $size: "$records" } },
        present: { $sum: { $size: { $filter: { input: "$records", cond: { $in: ["$$this.status", PRESENT] } } } } },
        checkIns: { $sum: { $size: { $filter: { input: "$records", cond: { $eq: [{ $type: "$$this.checkedInAt" }, "date"] } } } } },
        verified: { $sum: { $size: { $filter: { input: "$records", cond: { $eq: ["$$this.status", "PRESENT_VERIFIED"] } } } } },
      } },
    ]).toArray(),
    data.memberships.find({ institutionId, role: "student", status: "APPROVED" }, { projection: { userId: 1, "studentProfile.batchId": 1, "studentProfile.classId": 1 } }).toArray(),
    data.userDevices.aggregate<{ _id: ObjectId; installed: boolean; reachable: number }>([
      { $match: { institutionId, role: "student" } },
      { $sort: { lastSeenAt: -1 } },
      { $group: { _id: "$userId", installed: { $first: "$installed" }, reachable: { $max: { $cond: [{ $eq: [{ $type: "$push.endpoint" }, "string"] }, 1, 0] } } } },
    ]).toArray(),
    data.programs.find({ institutionId }, { projection: { "domains.classes._id": 1, "domains.classes.name": 1 } }).toArray(),
    data.attendanceSessions.aggregate<{ _id: ObjectId; name: string; sessions: number; manualSessions: number; lastSessionAt: Date }>([
      { $match: { institutionId, openedAt: { $gte: since }, state: { $ne: "CANCELLED" } } },
      { $group: { _id: "$teacherId", name: { $last: "$teacherName" }, sessions: { $sum: 1 }, manualSessions: { $sum: { $cond: [{ $eq: ["$locationMode", "MANUAL"] }, 1, 0] } }, lastSessionAt: { $max: "$openedAt" } } },
    ]).toArray(),
    // Check-ins still waiting for each teacher, however old.
    data.attendanceRecords.aggregate<{ _id: ObjectId; count: number }>([
      { $match: { institutionId, status: "PRESENT_UNVERIFIED" } },
      { $lookup: { from: "attendanceSessions", localField: "sessionId", foreignField: "_id", pipeline: [{ $project: { teacherId: 1 } }], as: "session" } },
      { $unwind: "$session" },
      { $group: { _id: "$session.teacherId", count: { $sum: 1 } } },
    ]).toArray(),
    data.memberships.find({ institutionId, role: "teacher", status: "APPROVED" }, { projection: { userId: 1, "staffProfile.fullName": 1 } }).toArray(),
    // Invitations by role and where they stand.
    data.staffInvites.aggregate<{ _id: { role: "student" | "teacher" | "admin"; state: string }; count: number }>([
      { $match: { institutionId } },
      { $group: { _id: { role: "$role", state: { $cond: [{ $ne: ["$status", "ACTIVE"] }, "$status", { $cond: [{ $gt: ["$expiresAt", now] }, "WAITING", "EXPIRED"] }] } }, count: { $sum: 1 } } },
    ]).toArray(),
    data.staffInvites.aggregate<{ _id: { batchId: ObjectId; classId: ObjectId }; count: number }>([
      { $match: { institutionId, role: "student", status: { $ne: "REVOKED" }, "studentPlacement.classId": { $type: "objectId" } } },
      { $group: { _id: { batchId: "$studentPlacement.batchId", classId: "$studentPlacement.classId" }, count: { $sum: 1 } } },
    ]).toArray(),
    // Students in each class who checked in at least once in the period.
    data.attendanceRecords.aggregate<{ _id: { batchId: ObjectId; classId: ObjectId }; students: number }>([
      { $match: { institutionId, checkedInAt: { $gte: since } } },
      { $lookup: { from: "attendanceSessions", localField: "sessionId", foreignField: "_id", pipeline: [{ $project: { batchId: 1, classId: 1 } }], as: "session" } },
      { $unwind: "$session" },
      { $group: { _id: { batchId: "$session.batchId", classId: "$session.classId" }, students: { $addToSet: "$studentId" } } },
      { $project: { students: { $size: "$students" } } },
    ]).toArray(),
    data.memberships.aggregate<{ _id: { role: string; status: string }; count: number }>([
      { $match: { institutionId } },
      { $group: { _id: { role: "$role", status: "$status" }, count: { $sum: 1 } } },
    ]).toArray(),
    // Each person's most recent device, for teachers and students alike.
    data.userDevices.aggregate<{ _id: ObjectId; role: string; platform: "android" | "ios" | "desktop" | "other"; installed: boolean; reachable: number; lastSeenAt: Date }>([
      { $match: { institutionId, role: { $in: ["student", "teacher"] } } },
      { $sort: { lastSeenAt: -1 } },
      { $group: { _id: "$userId", role: { $first: "$role" }, platform: { $first: "$platform" }, installed: { $max: "$installed" }, reachable: { $max: { $cond: [{ $eq: [{ $type: "$push.endpoint" }, "string"] }, 1, 0] } }, lastSeenAt: { $max: "$lastSeenAt" } } },
    ]).toArray(),
    data.attendanceSessions.aggregate<{ _id: ObjectId; sessions: number }>([
      { $match: { institutionId, state: { $ne: "CANCELLED" } } },
      { $group: { _id: "$teacherId", sessions: { $sum: 1 } } },
    ]).toArray(),
    data.attendanceRecords.aggregate<{ _id: null; ever: number; period: number }>([
      { $match: { institutionId, checkedInAt: { $type: "date" } } },
      { $group: { _id: "$studentId", last: { $max: "$checkedInAt" } } },
      { $group: { _id: null, ever: { $sum: 1 }, period: { $sum: { $cond: [{ $gte: ["$last", since] }, 1, 0] } } } },
    ]).toArray(),
    data.emailOutbox.aggregate<{ _id: string; count: number }>([
      { $match: { institutionId, kind: "INVITATION" } },
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]).toArray(),
    data.subjects.countDocuments({ institutionId, status: "ACTIVE" }),
    data.batches.countDocuments({ institutionId, status: "ACTIVE" }),
    // Opened links: recorded when the page opens in a browser; an accepted invitation was necessarily opened.
    data.staffInvites.aggregate<{ _id: string; count: number }>([
      { $match: { institutionId, status: { $ne: "REVOKED" }, $or: [{ openedAt: { $type: "date" } }, { status: "ACCEPTED" }] } },
      { $group: { _id: "$role", count: { $sum: 1 } } },
    ]).toArray(),
    // Signed in but never finished their details (the onboarding form).
    data.memberships.aggregate<{ _id: string; count: number }>([
      { $match: { institutionId, status: "APPROVED", $or: [{ studentProfile: { $type: "object" } }, { staffProfile: { $type: "object" } }] } },
      { $group: { _id: "$role", count: { $sum: 1 } } },
    ]).toArray(),
    data.userMilestones.find({ institutionId }, { projection: { userId: 1, role: 1, steps: 1 } }).toArray(),
    // Anyone whose location reached CollegeBox had allowed it, including before milestones were recorded.
    data.attendanceRecords.distinct("studentId", { institutionId, distanceMetres: { $gte: 0 } }),
    data.attendanceSessions.distinct("teacherId", { institutionId, teacherLocationEvidenceId: { $type: "objectId" } }),
    data.funnelCounters.aggregate<{ _id: { event: string; reason: string | null; role: string | null }; count: number }>([
      { $match: { institutionId, day: { $gte: dayIn(since, timezone) } } },
      { $group: { _id: { event: "$event", reason: "$reason", role: "$role" }, count: { $sum: "$count" } } },
      { $sort: { count: -1 } },
    ]).toArray(),
  ]);

  // Every day in the window, including quiet ones, in the college's time zone.
  const sessionsByDay = new Map(perDay.map((row) => [row._id, row.sessions]));
  const checkInsByDay = new Map(checkInsPerDay.map((row) => [row._id, row.checkIns]));
  const dayFormat = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" });
  const dayList: PilotDay[] = [];
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const day = dayFormat.format(new Date(Date.now() - offset * 86_400_000));
    if (!dayList.some((item) => item.day === day)) dayList.push({ day, sessions: sessionsByDay.get(day) ?? 0, checkIns: checkInsByDay.get(day) ?? 0 });
  }

  // Classes: students and their phones from the roster, attendance from the sessions held.
  const className = new Map<string, string>();
  for (const program of programs) for (const domain of program.domains ?? []) for (const item of domain.classes ?? []) className.set(item._id.toString(), item.name);
  const deviceByUser = new Map(devices.map((device) => [device._id.toString(), device]));
  const classes = new Map<string, PilotClass>();
  const classOf = (key: string, label: string) => { if (!classes.has(key)) classes.set(key, { key, label, invited: 0, students: 0, onApp: 0, installed: 0, notificationsOn: 0, checkedInStudents: 0, sessions: 0, records: 0, present: 0, checkIns: 0, verified: 0 }); return classes.get(key)!; };
  for (const row of sessionClasses) Object.assign(classOf(`${row._id.batchId}:${row._id.classId}`, row.label), { sessions: row.sessions, records: row.records, present: row.present, checkIns: row.checkIns, verified: row.verified });
  for (const member of students) {
    const profile = member.studentProfile;
    if (!profile?.classId) continue;
    const item = classOf(`${profile.batchId}:${profile.classId}`, className.get(profile.classId.toString()) ?? "Class");
    item.students += 1;
    const device = deviceByUser.get(member.userId.toString());
    if (device) item.onApp += 1;
    if (device?.installed) item.installed += 1;
    if (device?.reachable) item.notificationsOn += 1;
  }
  // Labels come from the sessions or the catalog; a class with invitations only uses the catalog name.
  for (const row of classInvites) classOf(`${row._id.batchId}:${row._id.classId}`, className.get(row._id.classId.toString()) ?? "Class").invited = row.count;
  for (const row of classCheckIns) { const item = classes.get(`${row._id.batchId}:${row._id.classId}`); if (item) item.checkedInStudents = row.students; }
  const batchLabel = new Map((await data.batches.find({ institutionId }, { projection: { label: 1 } }).toArray()).map((batch) => [batch._id.toString(), batch.label]));
  for (const item of classes.values()) if (!item.label.includes(" · ")) { const label = batchLabel.get(item.key.split(":")[0]); if (label) item.label = `${item.label} · ${label}`; }

  // Teachers: everyone approved, including those who haven't run a session yet.
  const review = new Map(teacherReview.map((row) => [row._id.toString(), row.count]));
  const lastDevice = new Map(allDevices.map((device) => [device._id.toString(), device]));
  const everRan = new Map(teachersEver.map((row) => [row._id.toString(), row.sessions]));
  const teacherFacts = (id: string) => { const device = lastDevice.get(id); return { totalSessions: everRan.get(id) ?? 0, device: device?.platform ?? null, installed: Boolean(device?.installed), lastSeenAt: device?.lastSeenAt ?? null }; };
  const ran = new Map(teacherSessions.map((row) => [row._id.toString(), row]));
  const teachers: PilotTeacher[] = teacherMembers.map((member) => {
    const id = member.userId.toString();
    const row = ran.get(id);
    return { id, name: row?.name ?? member.staffProfile?.fullName ?? "Teacher", sessions: row?.sessions ?? 0, manualSessions: row?.manualSessions ?? 0, lastSessionAt: row?.lastSessionAt ?? null, waitingReview: review.get(id) ?? 0, ...teacherFacts(id) };
  });
  for (const row of teacherSessions) if (!teachers.some((teacher) => teacher.id === row._id.toString())) teachers.push({ id: row._id.toString(), name: row.name, sessions: row.sessions, manualSessions: row.manualSessions, lastSessionAt: row.lastSessionAt, waitingReview: review.get(row._id.toString()) ?? 0, ...teacherFacts(row._id.toString()) });
  teachers.sort((a, b) => b.sessions - a.sessions || a.name.localeCompare(b.name));

  // From invitation to taking attendance, for each role.
  const invitation = (role: string, state: string) => invites.find((row) => row._id.role === role && row._id.state === state)?.count ?? 0;
  const members = (role: string, status: string) => memberStates.find((row) => row._id.role === role && row._id.status === status)?.count ?? 0;
  const joinedIds = (role: "teacher" | "student") => new Set((role === "teacher" ? teacherMembers : students).map((member) => member.userId.toString()));
  const roleDevices = (role: "teacher" | "student") => { const ids = joinedIds(role); return allDevices.filter((device) => ids.has(device._id.toString())); };
  const deviceMix = (list: typeof allDevices) => ({ android: list.filter((d) => d.platform === "android").length, ios: list.filter((d) => d.platform === "ios").length, desktop: list.filter((d) => d.platform === "desktop").length, other: list.filter((d) => d.platform === "other").length });
  const funnelFor = (role: "teacher" | "student"): RoleFunnel => {
    const used = roleDevices(role);
    const joined = members(role, "APPROVED");
    const linkOpened = opened.find((row) => row._id === role)?.count ?? 0;
    const finished = profiles.find((row) => row._id === role)?.count ?? 0;
    const ids = joinedIds(role);
    const allowed = new Set([...milestones.filter((item) => item.steps.locationAllowed).map((item) => item.userId.toString()), ...(role === "student" ? locatedStudents : locatedTeachers).map((id) => id.toString())].filter((id) => ids.has(id)));
    const setupShown = milestones.filter((item) => item.role === role && item.steps.setupShown).length;
    const setupDone = milestones.filter((item) => item.role === role && item.steps.setupDone).length;
    const invited = invitation(role, "ACCEPTED") + invitation(role, "WAITING") + invitation(role, "EXPIRED");
    const waiting = invitation(role, "WAITING");
    const expired = invitation(role, "EXPIRED");
    const pending = members(role, "PENDING") + members(role, "INVITED");
    const phones = used.filter((device) => device.platform === "android" || device.platform === "ios");
    const installed = used.filter((device) => device.installed).length;
    const active = used.filter((device) => device.lastSeenAt >= since).length;
    const iphonesNotInstalled = used.filter((device) => device.platform === "ios" && !device.installed).length;
    const steps: FunnelStep[] = [
      { key: "invited", label: "Invited", count: invited, of: null, hint: [waiting ? `${waiting} links not used yet` : "", expired ? `${expired} expired unused` : "", invitation(role, "REVOKED") ? `${invitation(role, "REVOKED")} revoked` : ""].filter(Boolean).join(" · ") || undefined },
      { key: "opened", label: "Opened the link", count: linkOpened, of: invited || null, base: "Invited" },
      { key: "joined", label: "Signed in", count: joined, of: linkOpened || null, base: "Opened the link", hint: pending ? `${pending} waiting for approval` : undefined },
      { key: "details", label: "Finished details", count: finished, of: joined, base: "Signed in", hint: joined - finished > 0 ? `${joined - finished} signed in but left the details form` : undefined },
      { key: "used", label: "Used the app", count: used.length, of: finished, base: "Finished details", hint: used.length ? `${phones.length} on a phone` : undefined },
      { key: "location", label: "Allowed location", count: allowed.size, of: used.length, base: "Used the app", hint: setupShown ? `Setup screen: ${setupDone} of ${setupShown} finished it` : undefined },
      { key: "installed", label: "Installed it", count: installed, of: used.length, base: "Used the app", hint: role === "student" && iphonesNotInstalled ? `${iphonesNotInstalled} on iPhone without it installed, so no notifications` : undefined },
    ];
    if (role === "student") steps.push({ key: "notifications", label: "Notifications on", count: used.filter((device) => device.reachable).length, of: used.length, base: "Used the app" });
    if (role === "teacher") {
      const ran = [...everRan.keys()].filter((id) => joinedIds("teacher").has(id)).length;
      steps.push({ key: "attendance", label: "Took attendance", count: ran, of: finished, base: "Finished details", hint: `${teacherSessions.length} in the last ${days} days` });
    } else {
      steps.push({ key: "attendance", label: "Checked in", count: studentsCheckedIn[0]?.ever ?? 0, of: finished, base: "Finished details", hint: `${studentsCheckedIn[0]?.period ?? 0} in the last ${days} days` });
    }
    steps.push({ key: "active", label: `Active in ${days} days`, count: active, of: finished, base: "Finished details" });
    return { steps, devices: deviceMix(used) };
  };
  const emailCount = (statuses: string[]) => emails.filter((row) => statuses.includes(row._id)).reduce((sum, row) => sum + row.count, 0);
  const classCount = programs.reduce((sum, program) => sum + (program.domains ?? []).reduce((inner, domain) => inner + (domain.classes?.length ?? 0), 0), 0);

  return {
    college: { id: institutionId.toString(), name: college.name, timezone, ...(totals.get(institutionId.toString()) ?? empty()) },
    days: dayList,
    classes: [...classes.values()].sort((a, b) => a.label.localeCompare(b.label)),
    teachers,
    problems: counters.map((row) => ({ event: row._id.event, reason: row._id.reason, role: row._id.role, count: row.count })),
    teacherFunnel: funnelFor("teacher"),
    studentFunnel: funnelFor("student"),
    setup: {
      admins: members("admin", "APPROVED"),
      programs: programs.length,
      classes: classCount,
      subjects,
      batches,
      invitations: (["teacher", "student", "admin"] as const).map((role) => ({ role, waiting: invitation(role, "WAITING"), expired: invitation(role, "EXPIRED"), accepted: invitation(role, "ACCEPTED"), revoked: invitation(role, "REVOKED") })),
      pendingApproval: memberStates.filter((row) => row._id.status === "PENDING" || row._id.status === "INVITED").reduce((sum, row) => sum + row.count, 0),
      inactiveMembers: memberStates.filter((row) => row._id.status === "REJECTED" || row._id.status === "DEACTIVATED").reduce((sum, row) => sum + row.count, 0),
      emails: { sent: emailCount(["SENT", "DELIVERED"]), failed: emailCount(["FAILED", "BOUNCED"]), queued: emailCount(["QUEUED", "PROCESSING"]) },
    },
  };
}

export type PilotHealth = { errors: { id: string; source: string; route: string; message: string; count: number; lastAt: Date; college: string | null }[]; errorsToday: number; overdueSessions: number; uninvitedSignIns: number };

// Across CollegeBox: recent errors and whether the scheduler that closes sessions is keeping up.
export async function pilotHealth(data: CollegeBoxCollections): Promise<PilotHealth> {
  const dayAgo = windowStart(1);
  const [errors, overdueSessions, uninvited] = await Promise.all([
    data.errorEvents.find({ lastAt: { $gte: windowStart(7) } }).sort({ lastAt: -1 }).limit(25).toArray(),
    // The cron closes expired sessions every minute; several minutes overdue means it has stopped.
    data.attendanceSessions.countDocuments({ state: "OPEN", closesAt: { $lt: new Date(Date.now() - 5 * 60_000) } }),
    // Sign-ins by accounts no college invited: often a student using a different Google account from the invited one.
    data.funnelCounters.aggregate<{ count: number }>([
      { $match: { institutionId: null, event: "sign_in_failed", lastAt: { $gte: windowStart(7) } } },
      { $group: { _id: null, count: { $sum: "$count" } } },
    ]).toArray(),
  ]);
  const ids = [...new Set(errors.map((error) => error.institutionId?.toString()).filter((id): id is string => Boolean(id)))];
  const names = new Map((ids.length ? await data.institutions.find({ _id: { $in: ids.map((id) => new ObjectId(id)) } }, { projection: { name: 1 } }).toArray() : []).map((college) => [college._id.toString(), college.name]));
  return {
    errors: errors.map((error) => ({ id: error._id.toString(), source: error.source, route: error.route, message: error.message, count: error.count, lastAt: error.lastAt, college: error.institutionId ? names.get(error.institutionId.toString()) ?? null : null })),
    errorsToday: errors.filter((error) => error.lastAt >= dayAgo).reduce((sum, error) => sum + error.count, 0),
    overdueSessions,
    uninvitedSignIns: uninvited[0]?.count ?? 0,
  };
}
