import "server-only";

import { ObjectId } from "mongodb";
import type { AppUser } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db/mongodb";
import { collections, type SessionType } from "@/lib/db/models";
import { dayRangeBounds, monthRange } from "@/lib/domain/date-range";
import type { AttendanceStatus } from "@/lib/domain/types";

export type CalendarClass = { status: AttendanceStatus; subject: string; sessionType: SessionType; time: string };

// One student's classes in a month, keyed by day (YYYY-MM-DD in the college's timezone), optionally for one subject.
export async function getStudentMonth(user: AppUser, month: string, subjectId: string | null): Promise<Record<string, CalendarClass[]>> {
  if (!user.activeInstitutionId) return {};
  const institutionId = new ObjectId(user.activeInstitutionId);
  const data = collections(await getDatabase());
  const timezone = (await data.institutions.findOne({ _id: institutionId }, { projection: { timezone: 1 } }))?.timezone ?? "Asia/Kolkata";
  const bounds = dayRangeBounds(monthRange(month), timezone)!;
  const subject = subjectId && ObjectId.isValid(subjectId) ? new ObjectId(subjectId) : null;
  const rows = await data.attendanceRecords.aggregate<{ status: AttendanceStatus; session: { openedAt: Date; subjectName?: string; className: string; sessionType?: SessionType } }>([
    { $match: { institutionId, studentId: new ObjectId(user.id), status: { $ne: "NOT_MARKED" } } },
    { $lookup: { from: "attendanceSessions", let: { sessionId: "$sessionId" }, pipeline: [{ $match: { institutionId, openedAt: bounds, ...(subject ? { subjectId: subject } : {}), $expr: { $eq: ["$_id", "$$sessionId"] } } }, { $project: { openedAt: 1, subjectName: 1, className: 1, sessionType: 1 } }], as: "session" } },
    { $unwind: "$session" },
    { $sort: { "session.openedAt": 1 } },
    { $project: { status: 1, session: 1 } },
  ], { maxTimeMS: 15_000 }).toArray();
  const days: Record<string, CalendarClass[]> = {};
  for (const row of rows) {
    const day = row.session.openedAt.toLocaleDateString("en-CA", { timeZone: timezone });
    (days[day] ??= []).push({ status: row.status, subject: row.session.subjectName ?? row.session.className, sessionType: row.session.sessionType ?? "LECTURE", time: row.session.openedAt.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: timezone }) });
  }
  return days;
}

export type RequestUpdate = { key: string; subject: string; sessionType: SessionType; approved: number; declined: number; decidedAt: Date };

// Regularization requests teachers decided in the last two weeks, one line per request (subject and type), newest
// first, plus how many classes still wait for a teacher.
export async function getStudentRequestUpdates(user: AppUser, days = 14): Promise<{ updates: RequestUpdate[]; waiting: number }> {
  if (!user.activeInstitutionId) return { updates: [], waiting: 0 };
  const institutionId = new ObjectId(user.activeInstitutionId);
  const studentId = new ObjectId(user.id);
  const data = collections(await getDatabase());
  const since = new Date(Date.now() - days * 86_400_000);
  const [decided, waiting] = await Promise.all([
    data.regularizationRequests.aggregate<{ _id: unknown; sessionId: ObjectId; sessionType?: SessionType; approved: number; declined: number; decidedAt: Date }>([
      { $match: { institutionId, studentId, status: { $in: ["APPROVED", "REJECTED"] }, decidedAt: { $gte: since } } },
      { $group: { _id: { $ifNull: ["$groupId", "$_id"] }, sessionId: { $first: "$sessionId" }, sessionType: { $first: "$sessionType" }, approved: { $sum: { $cond: [{ $eq: ["$status", "APPROVED"] }, 1, 0] } }, declined: { $sum: { $cond: [{ $eq: ["$status", "REJECTED"] }, 1, 0] } }, decidedAt: { $max: "$decidedAt" } } },
      { $sort: { decidedAt: -1 } },
      { $limit: 5 },
    ]).toArray(),
    data.regularizationRequests.countDocuments({ institutionId, studentId, status: "PENDING" }),
  ]);
  const sessions = decided.length ? await data.attendanceSessions.find({ _id: { $in: decided.map((item) => item.sessionId) }, institutionId }, { projection: { subjectName: 1, className: 1, sessionType: 1 } }).toArray() : [];
  const byId = new Map(sessions.map((session) => [session._id.toString(), session]));
  return {
    waiting,
    updates: decided.map((item) => {
      const session = byId.get(item.sessionId.toString());
      return { key: String(item._id), subject: session?.subjectName ?? session?.className ?? "Class", sessionType: item.sessionType ?? session?.sessionType ?? "LECTURE", approved: item.approved, declined: item.declined, decidedAt: item.decidedAt };
    }),
  };
}
