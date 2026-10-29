import "server-only";

import type { AppUser } from "@/lib/auth/session";
import { getAttendanceMinimum } from "@/lib/data/attendance-minimum";
import { getClassSemesterReport, type ClassKey } from "@/lib/data/teacher-register";
import { buildShortageList } from "@/lib/domain/class-reports";

// The low-attendance (shortage) list for one class and semester, against the college's minimum. Like the class
// semester report it covers every subject of the class, so any teacher or administrator of the college can see it.
export async function getLowAttendance(user: AppUser, key: ClassKey) {
  const [report, minimum] = await Promise.all([getClassSemesterReport(user, key), getAttendanceMinimum(user)]);
  if (!report) return null;
  return { label: report.label, college: report.college, institutionId: report.institutionId, actorId: report.actorId, minimum, students: report.rows.length, rows: buildShortageList(report, minimum) };
}
