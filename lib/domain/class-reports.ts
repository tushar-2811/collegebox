import { attendanceRate, countAttendance, emptyTotals, isPresent, type AttendanceTotals } from "./reports";
import type { AttendanceStatus } from "./types";
import type { SessionType } from "@/lib/db/models";
import { sessionTypeLabel } from "./lab-groups";
import { attendanceBuffer } from "./attendance-buffer";

export type ReportSession = { id: string; openedAt: Date; subjectId?: string | null; subjectName?: string | null; subjectCode?: string | null; teacherName: string; sessionType?: SessionType | null; labGroupName?: string | null };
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

// One column per subject and class type, e.g. "Operating Systems · Lab". heldByGroup counts labs per lab group.
export type ClassReportSubject = { key: string; name: string; code: string; sessionType: SessionType; teachers: string[]; classes: number; heldByGroup: Record<string, number> };

export function subjectColumnLabel(subject: Pick<ClassReportSubject, "name" | "code" | "sessionType">) {
  return `${subject.code ? `${subject.name} (${subject.code})` : subject.name} · ${sessionTypeLabel(subject.sessionType)}`;
}

function subjectKey(session: ReportSession) {
  return `${session.subjectId ?? "none"}:${session.sessionType ?? "LECTURE"}`;
}

// Every subject of one class in one semester, across all teachers: students × subjects (present/total).
export function buildClassSemesterReport(sessions: ReportSession[], records: ReportRecord[]) {
  const sessionMap = new Map(sessions.map((session) => [session.id, session]));
  const subjects = new Map<string, ClassReportSubject>();
  for (const session of sessions) {
    const key = subjectKey(session);
    const sessionType = session.sessionType ?? "LECTURE";
    const subject = subjects.get(key) ?? { key, name: session.subjectName ?? "Subject not recorded", code: session.subjectCode ?? "", sessionType, teachers: [], classes: 0, heldByGroup: {} };
    subject.classes += 1;
    if (sessionType === "LAB") {
      const group = session.labGroupName ?? "Whole class";
      subject.heldByGroup[group] = (subject.heldByGroup[group] ?? 0) + 1;
    }
    if (!subject.teachers.includes(session.teacherName)) subject.teachers.push(session.teacherName);
    subjects.set(key, subject);
  }
  const subjectList = [...subjects.values()].sort((first, second) => {
    const unrecorded = Number(first.key.startsWith("none")) - Number(second.key.startsWith("none"));
    return unrecorded || first.name.localeCompare(second.name) || first.sessionType.localeCompare(second.sessionType);
  });
  const totalsByStudent = new Map<string, { overall: AttendanceTotals; bySubject: Map<string, AttendanceTotals> }>();
  for (const record of records) {
    const session = sessionMap.get(record.sessionId);
    if (!session) continue;
    const entry = totalsByStudent.get(record.studentId) ?? { overall: emptyTotals(), bySubject: new Map<string, AttendanceTotals>() };
    const key = subjectKey(session);
    const subjectTotals = entry.bySubject.get(key) ?? emptyTotals();
    countAttendance(record.status, subjectTotals);
    countAttendance(record.status, entry.overall);
    entry.bySubject.set(key, subjectTotals);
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

// " (held: G1 8 · G2 8 · G3 7)" for lab columns, so an imbalance between groups is visible.
export function labsHeldText(heldByGroup: Record<string, number>) {
  const entries = Object.entries(heldByGroup).sort(([first], [second]) => first.localeCompare(second, undefined, { numeric: true }));
  return entries.length ? ` (held: ${entries.map(([group, count]) => `${group} ${count}`).join(" · ")})` : "";
}

export type ShortageSubject = { label: string; present: number; total: number; percentage: number; mustAttend: number | null };
export type ShortageRow = { student: { id: string; name: string; rollNumber: string }; overall: { present: number; total: number; percentage: number | null }; subjects: ShortageSubject[]; overallBelow: boolean };

// The low-attendance (shortage) list for one class and semester: every student below the minimum in any subject and
// type, or overall, with how many classes in a row they must attend to recover (null when it can't be reached).
// Lowest overall attendance first.
export function buildShortageList(report: ReturnType<typeof buildClassSemesterReport>, minimumPercent: number): ShortageRow[] {
  const recover = (present: number, total: number) => {
    const buffer = attendanceBuffer(present, total, minimumPercent);
    return buffer?.kind === "below" ? buffer.mustAttend : null;
  };
  return report.rows
    .map((row) => {
      const subjects = report.subjects.flatMap((subject, index) => {
        const totals = row.subjects[index];
        const percentage = attendanceRate(totals);
        return percentage !== null && percentage < minimumPercent ? [{ label: subjectColumnLabel(subject), present: totals.present, total: totals.total, percentage, mustAttend: recover(totals.present, totals.total) }] : [];
      });
      const overallBelow = row.percentage !== null && row.percentage < minimumPercent;
      return { student: row.student, overall: { present: row.overall.present, total: row.overall.total, percentage: row.percentage }, subjects, overallBelow };
    })
    .filter((row) => row.subjects.length || row.overallBelow)
    .sort((first, second) => (first.overall.percentage ?? 0) - (second.overall.percentage ?? 0) || first.student.rollNumber.localeCompare(second.student.rollNumber, undefined, { numeric: true }));
}
