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
export type PilotClass = { key: string; label: string; students: number; installed: number; notificationsOn: number; sessions: number; records: number; present: number; checkIns: number; verified: number };
export type PilotTeacher = { id: string; name: string; sessions: number; manualSessions: number; lastSessionAt: Date | null; waitingReview: number };
export type CollegePilotDetail = { college: CollegePilotRow; days: PilotDay[]; classes: PilotClass[]; teachers: PilotTeacher[] };

// One college in detail: day by day, class by class and teacher by teacher.
export async function collegePilotDetail(data: CollegeBoxCollections, institutionId: ObjectId, days: number): Promise<CollegePilotDetail | null> {
  const college = await data.institutions.findOne({ _id: institutionId }, { projection: { name: 1, timezone: 1 } });
  if (!college) return null;
  const since = windowStart(days);
  const timezone = college.timezone || "Asia/Kolkata";
  const match = { institutionId };
  const [totals, perDay, checkInsPerDay, sessionClasses, students, devices, programs, teacherSessions, teacherReview, teacherMembers] = await Promise.all([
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
  const classOf = (key: string, label: string) => { if (!classes.has(key)) classes.set(key, { key, label, students: 0, installed: 0, notificationsOn: 0, sessions: 0, records: 0, present: 0, checkIns: 0, verified: 0 }); return classes.get(key)!; };
  for (const row of sessionClasses) Object.assign(classOf(`${row._id.batchId}:${row._id.classId}`, row.label), { sessions: row.sessions, records: row.records, present: row.present, checkIns: row.checkIns, verified: row.verified });
  for (const member of students) {
    const profile = member.studentProfile;
    if (!profile?.classId) continue;
    const item = classOf(`${profile.batchId}:${profile.classId}`, className.get(profile.classId.toString()) ?? "Class");
    item.students += 1;
    const device = deviceByUser.get(member.userId.toString());
    if (device?.installed) item.installed += 1;
    if (device?.reachable) item.notificationsOn += 1;
  }

  // Teachers: everyone approved, including those who haven't run a session yet.
  const review = new Map(teacherReview.map((row) => [row._id.toString(), row.count]));
  const ran = new Map(teacherSessions.map((row) => [row._id.toString(), row]));
  const teachers: PilotTeacher[] = teacherMembers.map((member) => {
    const id = member.userId.toString();
    const row = ran.get(id);
    return { id, name: row?.name ?? member.staffProfile?.fullName ?? "Teacher", sessions: row?.sessions ?? 0, manualSessions: row?.manualSessions ?? 0, lastSessionAt: row?.lastSessionAt ?? null, waitingReview: review.get(id) ?? 0 };
  });
  for (const row of teacherSessions) if (!teachers.some((teacher) => teacher.id === row._id.toString())) teachers.push({ id: row._id.toString(), name: row.name, sessions: row.sessions, manualSessions: row.manualSessions, lastSessionAt: row.lastSessionAt, waitingReview: review.get(row._id.toString()) ?? 0 });
  teachers.sort((a, b) => b.sessions - a.sessions || a.name.localeCompare(b.name));

  return {
    college: { id: institutionId.toString(), name: college.name, timezone, ...(totals.get(institutionId.toString()) ?? empty()) },
    days: dayList,
    classes: [...classes.values()].sort((a, b) => a.label.localeCompare(b.label)),
    teachers,
  };
}

export type PilotHealth = { errors: { id: string; source: string; route: string; message: string; count: number; lastAt: Date; college: string | null }[]; errorsToday: number; overdueSessions: number };

// Across CollegeBox: recent errors and whether the scheduler that closes sessions is keeping up.
export async function pilotHealth(data: CollegeBoxCollections): Promise<PilotHealth> {
  const dayAgo = windowStart(1);
  const [errors, overdueSessions] = await Promise.all([
    data.errorEvents.find({ lastAt: { $gte: windowStart(7) } }).sort({ lastAt: -1 }).limit(25).toArray(),
    // The cron closes expired sessions every minute; several minutes overdue means it has stopped.
    data.attendanceSessions.countDocuments({ state: "OPEN", closesAt: { $lt: new Date(Date.now() - 5 * 60_000) } }),
  ]);
  const ids = [...new Set(errors.map((error) => error.institutionId?.toString()).filter((id): id is string => Boolean(id)))];
  const names = new Map((ids.length ? await data.institutions.find({ _id: { $in: ids.map((id) => new ObjectId(id)) } }, { projection: { name: 1 } }).toArray() : []).map((college) => [college._id.toString(), college.name]));
  return {
    errors: errors.map((error) => ({ id: error._id.toString(), source: error.source, route: error.route, message: error.message, count: error.count, lastAt: error.lastAt, college: error.institutionId ? names.get(error.institutionId.toString()) ?? null : null })),
    errorsToday: errors.filter((error) => error.lastAt >= dayAgo).reduce((sum, error) => sum + error.count, 0),
    overdueSessions,
  };
}
