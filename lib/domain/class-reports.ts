import { attendanceRate, countAttendance, emptyTotals, isPresent, type AttendanceTotals } from "./reports";
import type { AttendanceStatus } from "./types";

export type ReportSession = { id: string; openedAt: Date; subjectId?: string | null; subjectName?: string | null; subjectCode?: string | null; teacherName: string };
export type ReportRecord = { sessionId: string; studentId: string; studentName: string; rollNumber: string; status: AttendanceStatus };
export type RegisterCell = "P" | "A" | "R" | "–";

export const registerLegend = "P = present (verified, manual or regularized) · A = absent · R = awaiting teacher review, counted as absent · – = not on the class roster for that session";

export function registerCell(status: AttendanceStatus | undefined): RegisterCell {
  if (!status || status === "NOT_MARKED") return "–";
  if (isPresent(status)) return "P";
  return status === "PRESENT_UNVERIFIED" ? "R" : "A";
}

function studentsIn(records: ReportRecord[]) {
  const students = new Map<string, { id: string; name: string; rollNumber: string }>();
  for (const record of records) if (!students.has(record.studentId)) students.set(record.studentId, { id: record.studentId, name: record.studentName, rollNumber: record.rollNumber });
  return [...students.values()].sort((first, second) => first.rollNumber.localeCompare(second.rollNumber, undefined, { numeric: true }) || first.name.localeCompare(second.name));
}

// One teacher's sessions of one subject for one class: students × session dates.
export function buildRegister(sessions: ReportSession[], records: ReportRecord[]) {
  const ordered = [...sessions].sort((first, second) => first.openedAt.getTime() - second.openedAt.getTime());
  const byStudentSession = new Map(records.map((record) => [`${record.studentId}:${record.sessionId}`, record.status]));
  const rows = studentsIn(records).map((student) => {
    const totals = emptyTotals();
    const cells = ordered.map((session) => {
      const status = byStudentSession.get(`${student.id}:${session.id}`);
      if (status) countAttendance(status, totals);
      return registerCell(status);
    });
    return { student, cells, totals, percentage: attendanceRate(totals) };
  });
  return { sessions: ordered, rows };
}

export type ClassReportSubject = { key: string; name: string; code: string; teachers: string[]; classes: number };

// Every subject of one class in one semester, across all teachers: students × subjects (present/total).
export function buildClassSemesterReport(sessions: ReportSession[], records: ReportRecord[]) {
  const sessionMap = new Map(sessions.map((session) => [session.id, session]));
  const subjects = new Map<string, ClassReportSubject>();
  for (const session of sessions) {
    const key = session.subjectId ?? "none";
    const subject = subjects.get(key) ?? { key, name: session.subjectName ?? "Subject not recorded", code: session.subjectCode ?? "", teachers: [], classes: 0 };
    subject.classes += 1;
    if (!subject.teachers.includes(session.teacherName)) subject.teachers.push(session.teacherName);
    subjects.set(key, subject);
  }
  const subjectList = [...subjects.values()].sort((first, second) => (first.key === "none" ? 1 : second.key === "none" ? -1 : first.name.localeCompare(second.name)));
  const totalsByStudent = new Map<string, { overall: AttendanceTotals; bySubject: Map<string, AttendanceTotals> }>();
  for (const record of records) {
    const session = sessionMap.get(record.sessionId);
    if (!session) continue;
    const entry = totalsByStudent.get(record.studentId) ?? { overall: emptyTotals(), bySubject: new Map<string, AttendanceTotals>() };
    const subjectKey = session.subjectId ?? "none";
    const subjectTotals = entry.bySubject.get(subjectKey) ?? emptyTotals();
    countAttendance(record.status, subjectTotals);
    countAttendance(record.status, entry.overall);
    entry.bySubject.set(subjectKey, subjectTotals);
    totalsByStudent.set(record.studentId, entry);
  }
  const rows = studentsIn(records).map((student) => {
    const entry = totalsByStudent.get(student.id) ?? { overall: emptyTotals(), bySubject: new Map<string, AttendanceTotals>() };
    return {
      student,
      subjects: subjectList.map((subject) => entry.bySubject.get(subject.key) ?? emptyTotals()),
      overall: entry.overall,
      percentage: attendanceRate(entry.overall),
    };
  });
  return { subjects: subjectList, rows };
}
