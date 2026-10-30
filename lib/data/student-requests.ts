import "server-only";
import type { ObjectId } from "mongodb";
import type { AppUser } from "@/lib/auth/session";
import type { RegularizationStatus, SessionType } from "@/lib/db/models";
import { studentScope } from "@/lib/data/student-report";
import { sessionKindLabel } from "@/lib/domain/lab-groups";
import { summarizeRequests, type RequestState, type RequestSummary } from "@/lib/domain/request-status";
import type { AttendanceStatus } from "@/lib/domain/types";

type Row = {
  _id: ObjectId;
  groupId?: ObjectId;
  recordId: ObjectId;
  status: RegularizationStatus;
  attempt: number;
  reason: string;
  decisionNote?: string | null;
  createdAt: Date;
  decidedAt?: Date;
  recordStatus?: AttendanceStatus;
  session?: { subjectName?: string; sessionType?: SessionType; labGroupName?: string | null; teacherName: string; openedAt: Date };
};

// A request is CLOSED when the teacher settled the class directly instead; show the class's outcome.
function requestState(row: Row): RequestState {
  if (row.status !== "CLOSED") return row.status;
  return row.recordStatus === "PRESENT_MANUAL" || row.recordStatus === "PRESENT_VERIFIED" ? "APPROVED" : "REJECTED";
}

// The student's own regularization requests for their current semester, grouped as they sent them, for the
// "My requests" tab of the Regularize page.
export async function getStudentRequests(user: AppUser): Promise<{ timezone: string; requests: RequestSummary[] } | null> {
  const scope = await studentScope(user);
  if (!scope) return null;
  const { data, institutionId, userId, profile } = scope;
  const [rows, institution] = await Promise.all([
    data.regularizationRequests.aggregate<Row>([
      { $match: { institutionId, studentId: userId, termId: profile.termId } },
      { $sort: { createdAt: -1 } },
      { $limit: 300 },
      { $lookup: { from: "attendanceSessions", let: { sessionId: "$sessionId" }, pipeline: [{ $match: { institutionId, $expr: { $eq: ["$_id", "$$sessionId"] } } }, { $project: { _id: 0, subjectName: 1, sessionType: 1, labGroupName: 1, teacherName: 1, openedAt: 1 } }], as: "session" } },
      { $unwind: { path: "$session", preserveNullAndEmptyArrays: true } },
      { $lookup: { from: "attendanceRecords", let: { recordId: "$recordId" }, pipeline: [{ $match: { institutionId, $expr: { $eq: ["$_id", "$$recordId"] } } }, { $project: { _id: 0, status: 1 } }], as: "record" } },
      { $set: { recordStatus: { $first: "$record.status" } } },
      { $project: { record: 0 } },
    ]).toArray(),
    data.institutions.findOne({ _id: institutionId }, { projection: { timezone: 1 } }),
  ]);
  const requests = summarizeRequests(rows.map((row) => {
    const subject = row.session?.subjectName ?? "Subject not recorded";
    return {
      id: row._id.toString(),
      groupId: (row.groupId ?? row._id).toString(),
      recordId: row.recordId.toString(),
      status: requestState(row),
      attempt: row.attempt,
      reason: row.reason,
      decisionNote: row.decisionNote ?? null,
      createdAt: row.createdAt,
      decidedAt: row.decidedAt ?? null,
      subject,
      subjectKey: `${subject}|${row.session?.sessionType ?? "LECTURE"}`,
      kind: sessionKindLabel({ sessionType: row.session?.sessionType, labGroupName: row.session?.labGroupName }),
      teacher: row.session?.teacherName ?? "",
      sessionDate: row.session?.openedAt ?? row.createdAt,
    };
  }));
  return { timezone: institution?.timezone ?? "Asia/Kolkata", requests };
}
