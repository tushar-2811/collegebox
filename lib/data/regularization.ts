import "server-only";

import { ObjectId } from "mongodb";
import type { AppUser } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db/mongodb";
import { collections, type AttendanceRecordDocument, type AttendanceSessionDocument, type RegularizationRequestDocument, type RegularizationStatus, type SessionType } from "@/lib/db/models";

export type TeacherRegularizationRow = {
  id: string;
  // Sessions requested together share a group; requests made before grouping use their own id.
  groupId: string;
  status: RegularizationStatus;
  attempt: number;
  reason: string;
  decisionNote: string | null;
  previousRejection: string | null;
  studentName: string;
  rollNumber: string;
  className: string;
  classCode: string;
  subjectName: string | null;
  sessionType: SessionType;
  labGroupName: string | null;
  programName: string;
  batchLabel: string;
  sessionDate: string;
  requestedAt: string;
  decidedAt: string | null;
};

type JoinedRequest = RegularizationRequestDocument & {
  _id: ObjectId;
  record?: AttendanceRecordDocument;
  session?: AttendanceSessionDocument;
  profile?: { fullName?: string; rollNumber?: string };
  earlier: Pick<RegularizationRequestDocument, "attempt" | "decisionNote" | "status">[];
};

function scope(user: AppUser) {
  if (user.role !== "teacher" || !user.activeInstitutionId) return null;
  return { institutionId: new ObjectId(user.activeInstitutionId), teacherId: new ObjectId(user.id) };
}

export async function countPendingRegularizations(user: AppUser) {
  const owner = scope(user);
  if (!owner) return 0;
  return collections(await getDatabase()).regularizationRequests.countDocuments({ ...owner, status: "PENDING" });
}

export async function getTeacherRegularizationRequests(user: AppUser, { decidedLimit = 20 }: { decidedLimit?: number } = {}) {
  const owner = scope(user);
  if (!owner) return { pending: [], decided: [] };
  const data = collections(await getDatabase());
  const institution = await data.institutions.findOne({ _id: owner.institutionId }, { projection: { timezone: 1 } });
  const timezone = institution?.timezone ?? "Asia/Kolkata";
  const format = (value: Date, withTime = false) => value.toLocaleString("en-IN", withTime ? { dateStyle: "medium", timeStyle: "short", timeZone: timezone } : { dateStyle: "medium", timeZone: timezone });
  const join = [
    { $lookup: { from: "attendanceRecords", let: { recordId: "$recordId" }, pipeline: [{ $match: { institutionId: owner.institutionId, $expr: { $eq: ["$_id", "$$recordId"] } } }], as: "record" } },
    { $unwind: { path: "$record", preserveNullAndEmptyArrays: true } },
    { $lookup: { from: "attendanceSessions", let: { sessionId: "$sessionId" }, pipeline: [{ $match: { institutionId: owner.institutionId, $expr: { $eq: ["$_id", "$$sessionId"] } } }], as: "session" } },
    { $unwind: { path: "$session", preserveNullAndEmptyArrays: true } },
    { $lookup: { from: "memberships", let: { studentId: "$studentId" }, pipeline: [{ $match: { institutionId: owner.institutionId, $expr: { $eq: ["$userId", "$$studentId"] } } }, { $project: { _id: 0, fullName: "$studentProfile.fullName", rollNumber: "$studentProfile.rollNumber" } }], as: "profile" } },
    { $unwind: { path: "$profile", preserveNullAndEmptyArrays: true } },
    { $lookup: { from: "regularizationRequests", let: { recordId: "$recordId", attempt: "$attempt" }, pipeline: [{ $match: { institutionId: owner.institutionId, $expr: { $and: [{ $eq: ["$recordId", "$$recordId"] }, { $lt: ["$attempt", "$$attempt"] }] } } }, { $project: { _id: 0, attempt: 1, decisionNote: 1, status: 1 } }], as: "earlier" } },
  ];
  const [pending, decided] = await Promise.all([
    data.regularizationRequests.aggregate<JoinedRequest>([{ $match: { ...owner, status: "PENDING" } }, { $sort: { createdAt: 1 } }, { $limit: 200 }, ...join]).toArray(),
    data.regularizationRequests.aggregate<JoinedRequest>([{ $match: { ...owner, status: { $in: ["APPROVED", "REJECTED"] } } }, { $sort: { decidedAt: -1 } }, { $limit: decidedLimit }, ...join]).toArray(),
  ]);
  const toRow = (request: JoinedRequest): TeacherRegularizationRow => ({
    id: request._id.toString(),
    groupId: request.groupId?.toString() ?? request._id.toString(),
    status: request.status,
    attempt: request.attempt,
    reason: request.reason,
    decisionNote: request.decisionNote ?? null,
    previousRejection: request.earlier.find((earlier) => earlier.status === "REJECTED")?.decisionNote ?? null,
    studentName: request.record?.studentName ?? request.profile?.fullName ?? "Student",
    rollNumber: request.record?.rollNumber ?? request.profile?.rollNumber ?? "",
    className: request.session?.className ?? "Class",
    classCode: request.session?.classCode ?? "",
    subjectName: request.session?.subjectName ?? null,
    sessionType: request.session?.sessionType ?? "LECTURE",
    labGroupName: request.session?.labGroupName ?? null,
    programName: request.session?.programName ?? "",
    batchLabel: request.session?.batchLabel ?? "",
    sessionDate: request.session ? format(request.session.openedAt, true) : "",
    requestedAt: format(request.createdAt, true),
    decidedAt: request.decidedAt ? format(request.decidedAt, true) : null,
  });
  return { pending: pending.map(toRow), decided: decided.map(toRow) };
}
