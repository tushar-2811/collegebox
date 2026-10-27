import "server-only";
import { ObjectId } from "mongodb";
import type { AppUser } from "@/lib/auth/session";
import type { SessionType } from "@/lib/db/models";
import { finalizeExpiredSessions } from "@/lib/data/session-lifecycle";
import { studentScope } from "@/lib/data/student-report";
import { canRequestRegularization, type RegularizationState } from "@/lib/domain/regularization";
import type { AttendanceStatus } from "@/lib/domain/types";

// Every class the student was on the roster for in their current semester, for the Regularize page: what was held on
// each day, how the student was marked, and whether they can still ask for it to be regularized.

export type ClassStatus = "PRESENT" | "REGULARIZED" | "AWAITING_REVIEW" | "ABSENT" | "REQUEST_PENDING" | "NO_ATTEMPTS_LEFT";
export type StudentClass = {
  recordId: string;
  date: string; // YYYY-MM-DD in the college's timezone
  time: string;
  subject: string;
  code: string;
  sessionType: SessionType;
  labGroupName: string | null;
  teacher: string;
  status: ClassStatus;
  requestable: boolean;
  lastAttempt: boolean;
  declinedNote: string | null;
};
export type StudentSemesterClasses = { semester: string; timezone: string; firstDate: string | null; lastDate: string | null; classes: StudentClass[] };

type Row = {
  _id: ObjectId;
  status: AttendanceStatus;
  regularizedAt?: Date;
  requests: { attempt: number; status: RegularizationState; decisionNote?: string | null }[];
  session: { subjectName?: string; subjectCode?: string; sessionType?: SessionType; labGroupName?: string | null; teacherName: string; openedAt: Date; state: "OPEN" | "CLOSED" | "CANCELLED"; termId: ObjectId };
};

export async function getStudentSemesterClasses(user: AppUser): Promise<StudentSemesterClasses | null> {
  const scope = await studentScope(user);
  if (!scope) return null;
  const { data, institutionId, userId, profile } = scope;
  await finalizeExpiredSessions({ institutionId });
  const [rows, institution, term] = await Promise.all([
    data.attendanceRecords.aggregate<Row>([
      { $match: { institutionId, studentId: userId } },
      { $lookup: { from: "attendanceSessions", let: { sessionId: "$sessionId" }, pipeline: [{ $match: { institutionId, termId: profile.termId, state: "CLOSED", $expr: { $eq: ["$_id", "$$sessionId"] } } }, { $project: { subjectName: 1, subjectCode: 1, sessionType: 1, labGroupName: 1, teacherName: 1, openedAt: 1, state: 1, termId: 1 } }], as: "session" } },
      { $unwind: "$session" },
      { $lookup: { from: "regularizationRequests", let: { recordId: "$_id" }, pipeline: [{ $match: { institutionId, studentId: userId, $expr: { $eq: ["$recordId", "$$recordId"] } } }, { $project: { _id: 0, attempt: 1, status: 1, decisionNote: 1 } }], as: "requests" } },
      { $project: { status: 1, regularizedAt: 1, session: 1, requests: 1 } },
      { $sort: { "session.openedAt": -1 } },
      { $limit: 2000 },
    ]).toArray(),
    data.institutions.findOne({ _id: institutionId }, { projection: { timezone: 1 } }),
    data.academicTerms.findOne({ _id: profile.termId, institutionId }, { projection: { name: 1 } }),
  ]);
  const timezone = institution?.timezone ?? "Asia/Kolkata";
  const day = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: timezone });
  const time = new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", timeZone: timezone });
  const classes = rows.map((row): StudentClass => {
    const eligibility = canRequestRegularization({ recordStatus: row.status, sessionState: row.session.state, sessionTermId: row.session.termId.toString(), currentTermId: profile.termId.toString(), previous: row.requests });
    const declined = [...row.requests].sort((first, second) => second.attempt - first.attempt).find((request) => request.status === "REJECTED");
    let status: ClassStatus;
    if (row.status === "PRESENT_VERIFIED" || row.status === "PRESENT_MANUAL") status = row.regularizedAt ? "REGULARIZED" : "PRESENT";
    else if (row.status === "PRESENT_UNVERIFIED") status = "AWAITING_REVIEW";
    else if (!eligibility.ok && eligibility.reason === "PENDING_EXISTS") status = "REQUEST_PENDING";
    else if (!eligibility.ok && eligibility.reason === "NO_ATTEMPTS_LEFT") status = "NO_ATTEMPTS_LEFT";
    else status = "ABSENT";
    return {
      recordId: row._id.toString(),
      date: day.format(row.session.openedAt),
      time: time.format(row.session.openedAt),
      subject: row.session.subjectName ?? "Subject not recorded",
      code: row.session.subjectCode ?? "",
      sessionType: row.session.sessionType ?? "LECTURE",
      labGroupName: row.session.labGroupName ?? null,
      teacher: row.session.teacherName,
      status,
      requestable: eligibility.ok,
      lastAttempt: eligibility.ok && eligibility.attempt > 1,
      declinedNote: declined?.decisionNote ?? null,
    };
  });
  return { semester: term?.name ?? "Current semester", timezone, firstDate: classes.at(-1)?.date ?? null, lastDate: classes[0]?.date ?? null, classes };
}
