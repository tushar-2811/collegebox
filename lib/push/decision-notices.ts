import "server-only";
import type { Db, ObjectId } from "mongodb";
import { collections, type AttendanceSessionDocument } from "@/lib/db/models";
import { combineNotices, regularizationNotice, reviewNotice, type NoticeText } from "@/lib/domain/student-notices";
import { sendStudentNotices, type StudentNotice } from "@/lib/push/send";

async function context(database: Db, institutionId: ObjectId, sessionIds: ObjectId[]) {
  const data = collections(database);
  const [institution, sessions] = await Promise.all([
    data.institutions.findOne({ _id: institutionId }, { projection: { timezone: 1 } }),
    data.attendanceSessions.find({ institutionId, _id: { $in: sessionIds } }, { projection: { subjectName: 1, className: 1, sessionType: 1, labGroupName: 1, openedAt: 1, subjectId: 1 } }).toArray(),
  ]);
  return { data, timezone: institution?.timezone ?? "Asia/Kolkata", sessions: new Map(sessions.map((session) => [session._id.toString(), session as AttendanceSessionDocument & { _id: ObjectId }])) };
}

function perStudent(entries: { studentId: ObjectId; notice: NoticeText }[]): StudentNotice[] {
  const grouped = new Map<string, { studentId: ObjectId; notices: NoticeText[] }>();
  for (const entry of entries) {
    const key = entry.studentId.toString();
    grouped.set(key, { studentId: entry.studentId, notices: [...(grouped.get(key)?.notices ?? []), entry.notice] });
  }
  return [...grouped.values()].map(({ studentId, notices }) => ({ studentId, ...combineNotices(notices) }));
}

// After a teacher approves or declines regularization requests: one notification per student, per request they sent.
export async function notifyRegularizationDecisions(database: Db, institutionId: ObjectId, actorId: ObjectId, requestIds: ObjectId[]) {
  const requests = await collections(database).regularizationRequests.find({ institutionId, _id: { $in: requestIds }, status: { $in: ["APPROVED", "REJECTED"] } }).toArray();
  if (!requests.length) return null;
  const { timezone, sessions } = await context(database, institutionId, requests.map((request) => request.sessionId));
  const groups = new Map<string, typeof requests>();
  for (const request of requests) {
    const key = `${request.studentId.toString()}:${(request.groupId ?? request._id).toString()}`;
    groups.set(key, [...(groups.get(key) ?? []), request]);
  }
  const entries = [...groups.values()].flatMap((group) => {
    const session = sessions.get(group[0].sessionId.toString());
    if (!session) return [];
    const dateOf = (request: (typeof group)[number]) => sessions.get(request.sessionId.toString())?.openedAt ?? request.createdAt;
    const note = group.find((request) => request.status === "REJECTED" && request.decisionNote)?.decisionNote ?? null;
    return [{ studentId: group[0].studentId, notice: regularizationNotice({ subject: session, approved: group.filter((request) => request.status === "APPROVED").map(dateOf), declined: group.filter((request) => request.status === "REJECTED").map(dateOf), note, groupId: (group[0].groupId ?? group[0]._id).toString(), timezone }) }];
  });
  return sendStudentNotices(database, institutionId, actorId, perStudent(entries), "decision");
}

// After a teacher reviews check-ins or changes attendance after class: the records as they now stand, grouped per
// student and subject.
export async function notifyAttendanceReviews(database: Db, institutionId: ObjectId, actorId: ObjectId, recordIds: ObjectId[]) {
  const records = await collections(database).attendanceRecords.find({ institutionId, _id: { $in: recordIds }, status: { $in: ["PRESENT_MANUAL", "PRESENT_VERIFIED", "ABSENT"] } }).toArray();
  if (!records.length) return null;
  const { timezone, sessions } = await context(database, institutionId, records.map((record) => record.sessionId));
  const groups = new Map<string, typeof records>();
  for (const record of records) {
    const session = sessions.get(record.sessionId.toString());
    const key = `${record.studentId.toString()}:${session?.subjectId?.toString() ?? session?.className}:${session?.sessionType ?? "LECTURE"}`;
    groups.set(key, [...(groups.get(key) ?? []), record]);
  }
  const entries = [...groups.entries()].flatMap(([key, group]) => {
    const session = sessions.get(group[0].sessionId.toString());
    if (!session) return [];
    const dateOf = (record: (typeof group)[number]) => sessions.get(record.sessionId.toString())?.openedAt ?? record.createdAt;
    const absent = group.filter((record) => record.status === "ABSENT");
    return [{ studentId: group[0].studentId, notice: reviewNotice({ subject: session, present: group.filter((record) => record.status !== "ABSENT").map(dateOf), absent: absent.map(dateOf), reason: typeof absent[0]?.reason === "string" ? absent[0].reason : null, key: `${key}:${group.map((record) => record._id.toString()).join(",")}`.slice(0, 120), timezone }) }];
  });
  return sendStudentNotices(database, institutionId, actorId, perStudent(entries), "review");
}
