import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getCurrentUser } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db/mongodb";
import { collections } from "@/lib/db/models";
import { DEFAULT_MINIMUM_ATTENDANCE } from "@/lib/domain/attendance-buffer";
import { attendanceRate, countAttendance, emptyTotals } from "@/lib/domain/reports";
import type { AttendanceStatus } from "@/lib/domain/types";
import { withApiGuard } from "@/lib/security/api-guard";

// A quick look at one student from the live roster: their attendance in this session's class, subject and type this
// semester, and their last five classes of it. Only the session's teacher or an administrator may ask.
async function studentQuickLook(_request: Request, { params }: { params: Promise<{ id: string; studentId: string }> }) {
  const user = await getCurrentUser();
  if (!user || !user.activeInstitutionId) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  const { id, studentId } = await params;
  if (!ObjectId.isValid(id) || !ObjectId.isValid(studentId)) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const institutionId = new ObjectId(user.activeInstitutionId);
  const data = collections(await getDatabase());
  const session = await data.attendanceSessions.findOne({ _id: new ObjectId(id), institutionId });
  if (!session) return NextResponse.json({ error: "Session not found" }, { status: 404 });
  if (!(user.role === "admin" || (user.role === "teacher" && session.teacherId.toString() === user.id))) return NextResponse.json({ error: "Not authorized" }, { status: 403 });
  // The roster identifies students by their attendance record in this session; a student id works too.
  const asked = new ObjectId(studentId);
  const rosterRecord = await data.attendanceRecords.findOne({ institutionId, sessionId: session._id, $or: [{ _id: asked }, { studentId: asked }] }, { projection: { studentId: 1 } });
  if (!rosterRecord) return NextResponse.json({ error: "This student is not on the roster." }, { status: 404 });
  const student = rosterRecord.studentId;

  const sessionType = session.sessionType ?? "LECTURE";
  const sameClasses = await data.attendanceSessions.find({ institutionId, termId: session.termId, classId: session.classId, batchId: session.batchId, ...(session.subjectId ? { subjectId: session.subjectId } : {}), sessionType: sessionType === "LECTURE" ? { $ne: "LAB" as const } : "LAB", state: "CLOSED" }, { projection: { openedAt: 1 } }).sort({ openedAt: -1 }).limit(500).toArray();
  const records = sameClasses.length ? await data.attendanceRecords.find({ institutionId, studentId: student, sessionId: { $in: sameClasses.map((item) => item._id) } }, { projection: { sessionId: 1, status: 1, regularizedAt: 1 } }).toArray() : [];
  const bySession = new Map(records.map((record) => [record.sessionId.toString(), record]));
  const totals = emptyTotals();
  for (const record of records) countAttendance(record.status as AttendanceStatus, totals);
  const institution = await data.institutions.findOne({ _id: institutionId }, { projection: { timezone: 1, minimumAttendancePercent: 1 } });
  const timezone = institution?.timezone ?? "Asia/Kolkata";
  const recent = sameClasses.filter((item) => bySession.has(item._id.toString())).slice(0, 5).map((item) => {
    const record = bySession.get(item._id.toString())!;
    return { date: item.openedAt.toLocaleString("en-IN", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: timezone }), status: record.status, regularized: record.regularizedAt instanceof Date };
  });
  return NextResponse.json({ subject: session.subjectName ?? session.className, sessionType, present: totals.present, total: totals.total, percentage: attendanceRate(totals), awaitingReview: totals.pendingReview, minimumPercent: institution?.minimumAttendancePercent ?? DEFAULT_MINIMUM_ATTENDANCE, recent });
}

export const GET = withApiGuard(studentQuickLook, { limit: 120 });
