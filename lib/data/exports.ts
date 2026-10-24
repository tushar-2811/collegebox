import "server-only";

import { ObjectId, type Document, type Filter, type WithId } from "mongodb";
import type { AppUser } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db/mongodb";
import { collections, type AttendanceRecordDocument, type AttendanceSessionDocument } from "@/lib/db/models";
import type { AttendanceExportFilters, AttendanceExportOption, AttendanceExportOptions } from "@/lib/domain/report-filters";
import { finalizeExpiredSessions } from "@/lib/data/session-lifecycle";
import { sessionTypeLabel } from "@/lib/domain/lab-groups";
import { countAttendance, emptyTotals, institutionDayBoundary, summaryPercentage, type AttendanceTotals } from "@/lib/domain/reports";

export type { AttendanceExportFilters, AttendanceExportOptions } from "@/lib/domain/report-filters";

export const attendanceExportHeaders = ["Roll number", "Student", "Program", "Batch", "Semester", "Domain", "Class", "Subject", "Type", "Lab group", "Session date", "Attendance result", "Regularized", "Verification note", "Teacher", "Checked in at", "Reviewed at"];
export const attendanceSummaryHeaders = ["Roll number", "Student", "Program", "Batch", "Semester", "Class", "Subject", "Type", "Classes held", "Present", "Absent", "Awaiting review (counted absent)", "Attendance %"];

export async function getReportContext(user: AppUser) {
  const institution = user.activeInstitutionId ? await collections(await getDatabase()).institutions.findOne({ _id: new ObjectId(user.activeInstitutionId), status: "ACTIVE", registrationStatus: "APPROVED" }) : null;
  if (!institution) throw new Error("No active college is available for reporting.");
  return { institutionName: institution.name, timezone: institution.timezone, generatedAt: new Date() };
}

function escapedRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

async function authorizedSessions(user: AppUser, filters: AttendanceExportFilters = {}) {
  if (!user.activeInstitutionId) return [];
  await finalizeExpiredSessions({ institutionId: new ObjectId(user.activeInstitutionId), ...(user.role === "teacher" ? { teacherId: new ObjectId(user.id) } : {}) });
  const database = await getDatabase();
  const institutionId = new ObjectId(user.activeInstitutionId);
  const { timezone } = await getReportContext(user);
  const query: Filter<AttendanceSessionDocument> = { institutionId };
  if (filters.sessionId) query._id = new ObjectId(filters.sessionId);
  if (user.role === "teacher") query.teacherId = new ObjectId(user.id);
  if (filters.programId) query.programId = new ObjectId(filters.programId);
  if (filters.batchId) query.batchId = new ObjectId(filters.batchId);
  if (filters.termId) query.termId = new ObjectId(filters.termId);
  if (filters.classId) query.classId = new ObjectId(filters.classId);
  if (filters.subjectId) query.subjectId = new ObjectId(filters.subjectId);
  if (filters.from || filters.to) {
    query.openedAt = {};
    if (filters.from) query.openedAt.$gte = institutionDayBoundary(filters.from, timezone);
    if (filters.to) query.openedAt.$lt = institutionDayBoundary(filters.to, timezone, true);
  }
  return collections(database).attendanceSessions.find(query).sort({ openedAt: -1 }).toArray();
}

function uniqueOptions(values: AttendanceExportOption[]) {
  return [...new Map(values.map((value) => [value.id, value])).values()].sort((a, b) => a.label.localeCompare(b.label));
}

export async function getAttendanceExportOptions(user: AppUser): Promise<AttendanceExportOptions> {
  const sessions = await authorizedSessions(user);
  return {
    programs: uniqueOptions(sessions.map((session) => ({ id: session.programId.toString(), label: session.programName }))),
    batches: uniqueOptions(sessions.map((session) => ({ id: session.batchId.toString(), label: session.batchLabel }))),
    terms: uniqueOptions(sessions.map((session) => ({ id: session.termId.toString(), label: session.termName }))),
    classes: uniqueOptions(sessions.map((session) => ({ id: session.classId.toString(), label: [session.classCode, session.className].filter(Boolean).join(" · ") }))),
    subjects: uniqueOptions(sessions.flatMap((session) => session.subjectId ? [{ id: session.subjectId.toString(), label: `${session.subjectName} (${session.subjectCode})` }] : [])),
  };
}

export function attendanceExportPipeline(user: Pick<AppUser, "id" | "role" | "activeInstitutionId">, filters: AttendanceExportFilters, timezone: string): Document[] {
  if (!user.activeInstitutionId) return [{ $match: { _id: { $exists: false } } }];
  const institutionId = new ObjectId(user.activeInstitutionId);
  const recordFilter: Filter<AttendanceRecordDocument> = { institutionId };
  if (user.role === "student") recordFilter.studentId = new ObjectId(user.id);
  if (filters.status) recordFilter.status = filters.status;
  const sessionFilter: Filter<AttendanceSessionDocument> = { institutionId };
  if (user.role === "teacher") sessionFilter.teacherId = new ObjectId(user.id);
  for (const key of ["programId", "batchId", "termId", "classId", "subjectId"] as const) if (filters[key]) sessionFilter[key] = new ObjectId(filters[key]);
  if (filters.sessionId) recordFilter.sessionId = new ObjectId(filters.sessionId);
  if (filters.from || filters.to) {
    sessionFilter.openedAt = {};
    if (filters.from) sessionFilter.openedAt.$gte = institutionDayBoundary(filters.from, timezone);
    if (filters.to) sessionFilter.openedAt.$lt = institutionDayBoundary(filters.to, timezone, true);
  }
  const pipeline: Document[] = [
    { $match: recordFilter },
    { $lookup: { from: "attendanceSessions", let: { sessionId: "$sessionId" }, pipeline: [{ $match: { ...sessionFilter, $expr: { $eq: ["$_id", "$$sessionId"] } } }], as: "session" } },
    { $unwind: "$session" },
    { $lookup: { from: "memberships", let: { studentId: "$studentId" }, pipeline: [{ $match: { institutionId, $expr: { $eq: ["$userId", "$$studentId"] } } }, { $project: { studentProfile: 1 } }], as: "membership" } },
    { $unwind: { path: "$membership", preserveNullAndEmptyArrays: true } },
    { $set: { studentName: { $ifNull: ["$studentName", { $ifNull: ["$membership.studentProfile.fullName", "Student"] }] }, rollNumber: { $ifNull: ["$rollNumber", { $ifNull: ["$membership.studentProfile.rollNumber", ""] }] } } },
  ];
  if (filters.student && user.role !== "student") pipeline.push({ $match: { $or: [{ studentName: new RegExp(escapedRegex(filters.student), "i") }, { rollNumber: new RegExp(escapedRegex(filters.student), "i") }] } });
  return pipeline;
}

type ExportEntry = WithId<AttendanceRecordDocument> & { session: WithId<AttendanceSessionDocument>; studentName: string; rollNumber: string };

async function* attendanceEntries(user: AppUser, filters: AttendanceExportFilters = {}) {
  if (!user.activeInstitutionId) return;
  await finalizeExpiredSessions({ institutionId: new ObjectId(user.activeInstitutionId), ...(user.role === "teacher" ? { teacherId: new ObjectId(user.id) } : {}) });
  const { timezone } = await getReportContext(user);
  const cursor = collections(await getDatabase()).attendanceRecords.aggregate<ExportEntry>([
    ...attendanceExportPipeline(user, filters, timezone), { $sort: { "session.openedAt": 1, rollNumber: 1, _id: 1 } },
  ], { allowDiskUse: true, batchSize: 500, maxTimeMS: 60_000 });
  try { for await (const entry of cursor) yield { entry, timezone }; }
  finally { await cursor.close(); }
}

export async function getAttendanceExportCount(user: AppUser, filters: AttendanceExportFilters = {}) {
  if (!user.activeInstitutionId) return 0;
  await finalizeExpiredSessions({ institutionId: new ObjectId(user.activeInstitutionId), ...(user.role === "teacher" ? { teacherId: new ObjectId(user.id) } : {}) });
  const { timezone } = await getReportContext(user);
  const counts = await collections(await getDatabase()).attendanceRecords.aggregate<{ total: number }>([
    ...attendanceExportPipeline(user, filters, timezone), { $count: "total" },
  ], { maxTimeMS: 60_000 }).toArray();
  return counts[0]?.total ?? 0;
}

function subjectLabel(session: AttendanceSessionDocument) {
  return session.subjectName ? `${session.subjectName} (${session.subjectCode})` : "";
}

export async function* iterateAttendanceExportRows(user: AppUser, filters: AttendanceExportFilters = {}) {
  for await (const { entry, timezone } of attendanceEntries(user, filters)) {
    const session = entry.session;
    const formatDate = (value?: Date) => value?.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: timezone }) ?? "";
    yield [entry.rollNumber, entry.studentName, session.programName, session.batchLabel, session.termName, session.domainName, session.className, subjectLabel(session), sessionTypeLabel(session.sessionType ?? "LECTURE"), session.labGroupName ?? "",
      formatDate(session.openedAt), entry.status, entry.regularizedAt ? "Yes" : "", entry.reason ?? "", session.teacherName, formatDate(entry.checkedInAt), formatDate(entry.reviewedAt)];
  }
}

export async function getAttendanceSummaryRows(user: AppUser, filters: AttendanceExportFilters = {}) {
  const groups = new Map<string, { labels: string[]; totals: AttendanceTotals }>();
  for await (const { entry } of attendanceEntries(user, filters)) {
    const session = entry.session;
    const key = [entry.studentId, session.programId, session.batchId, session.termId, session.classId, session.subjectId ?? "none", session.sessionType ?? "LECTURE"].join(":");
    const group = groups.get(key) ?? { labels: [entry.rollNumber, entry.studentName, session.programName, session.batchLabel, session.termName, `${session.domainName} / ${session.className}`, subjectLabel(session), sessionTypeLabel(session.sessionType ?? "LECTURE")], totals: emptyTotals() };
    countAttendance(entry.status, group.totals);
    groups.set(key, group);
  }
  return [...groups.values()].sort((first, second) => first.labels[0].localeCompare(second.labels[0])).map(({ labels, totals }) => [...labels, String(totals.total), String(totals.present), String(totals.absent), String(totals.pendingReview), summaryPercentage(totals)]);
}
