import { NextResponse } from "next/server";
import { getStudentAttendance, getUserContext } from "@/lib/data/live";
import { getStudentIdCard } from "@/lib/data/student-id";
import { getStudentSemesterReport, getStudentSemesters } from "@/lib/data/student-report";
import { parseDayRange } from "@/lib/domain/date-range";
import { creditBanner, mobileUser, noStore, searchOf, text } from "@/lib/mobile/api";
import { withApiGuard } from "@/lib/security/api-guard";

// The app's student home, the same data as the website's /student page: the chosen semester's report (overall and by
// subject, with what can still be regularized), the student's semesters, recent classes (optionally by date range or
// subject), the ID card and the credit banner. ?term=&from=&to=&subject=
async function studentHome(request: Request) {
  const guard = await mobileUser("student");
  if (guard.response) return guard.response;
  const { user } = guard;
  const search = searchOf(request);
  const range = parseDayRange(search.get("from") ?? undefined, search.get("to") ?? undefined);
  const subjectId = text(search, "subject");
  const requestedTerm = text(search, "term");
  const [context, attendance, semesters, card, credit] = await Promise.all([
    getUserContext(user),
    getStudentAttendance(user, 1, range, subjectId),
    getStudentSemesters(user),
    getStudentIdCard(user),
    creditBanner(user, "home"),
  ]);
  // Only the student's own semesters can be chosen; anything else falls back to the current semester.
  const report = (requestedTerm && semesters.some((semester) => semester.id === requestedTerm) ? await getStudentSemesterReport(user, requestedTerm) : null) ?? await getStudentSemesterReport(user);
  return NextResponse.json({
    name: user.name,
    context: context.context,
    semesters,
    report: report ? {
      semester: report.semester,
      college: report.college,
      student: report.student,
      overall: report.overall,
      subjects: report.subjects.map((subject) => ({ key: subject.key, subjectId: subject.subjectId, subject: subject.subject, code: subject.code, sessionType: subject.sessionType, present: subject.present, absent: subject.absent, total: subject.total, pendingReview: subject.pendingReview, percentage: subject.percentage, requestable: subject.requestable.length, pendingRequests: subject.pendingRequests })),
    } : null,
    recent: attendance.rows.slice(0, 6),
    subjects: attendance.subjects,
    range,
    timezone: attendance.timezone,
    card,
    credit,
  }, noStore);
}

export const GET = withApiGuard(studentHome, { limit: 60 });
