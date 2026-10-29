import "server-only";

import type { ObjectId } from "mongodb";
import { collections, type AttendanceSessionDocument } from "@/lib/db/models";
import type { Db, WithId } from "mongodb";
import { DEFAULT_MINIMUM_ATTENDANCE } from "@/lib/domain/attendance-buffer";
import { countAttendance, emptyTotals } from "@/lib/domain/reports";
import type { AttendanceStatus } from "@/lib/domain/types";

export type CheckInStanding = { subject: string; sessionType: "LECTURE" | "LAB"; present: number; total: number; minimumPercent: number };

// A student's attendance in the subject and type of the session they just checked into (this semester), counting the
// new check-in as if the session had closed, so the success screen can say "now 86% · you can miss 3 more".
export async function checkInStanding(database: Db, session: WithId<AttendanceSessionDocument>, studentId: ObjectId, status: AttendanceStatus): Promise<CheckInStanding | null> {
  if (!session.subjectId) return null;
  const data = collections(database);
  const sessionType = session.sessionType ?? "LECTURE";
  const [rows, institution] = await Promise.all([
    data.attendanceRecords.aggregate<{ status: AttendanceStatus }>([
      { $match: { institutionId: session.institutionId, studentId, sessionId: { $ne: session._id } } },
      { $lookup: { from: "attendanceSessions", let: { sessionId: "$sessionId" }, pipeline: [{ $match: { institutionId: session.institutionId, termId: session.termId, subjectId: session.subjectId, sessionType: sessionType === "LECTURE" ? { $in: ["LECTURE", null] } : "LAB", state: "CLOSED", $expr: { $eq: ["$_id", "$$sessionId"] } } }, { $project: { _id: 1 } }], as: "session" } },
      { $match: { "session.0": { $exists: true } } },
      { $project: { _id: 0, status: 1 } },
    ], { maxTimeMS: 5_000 }).toArray(),
    data.institutions.findOne({ _id: session.institutionId }, { projection: { minimumAttendancePercent: 1 } }),
  ]);
  const totals = emptyTotals();
  for (const row of rows) countAttendance(row.status, totals);
  countAttendance(status, totals);
  return { subject: session.subjectName ?? session.className, sessionType, present: totals.present, total: totals.total, minimumPercent: institution?.minimumAttendancePercent ?? DEFAULT_MINIMUM_ATTENDANCE };
}
