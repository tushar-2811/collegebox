import { NextResponse } from "next/server";
import { getStudentAttendance } from "@/lib/data/live";
import { getStudentSemesters } from "@/lib/data/student-report";
import { parseDayRange } from "@/lib/domain/date-range";
import { parseHistoryStatus } from "@/lib/domain/history-filter";
import { mobileUser, noStore, pageOf, searchOf, text } from "@/lib/mobile/api";
import { withApiGuard } from "@/lib/security/api-guard";

// The app's History list, the same as the website's /student/history list view: 50 classes a page with the same
// filters (?page=&from=&to=&subject=&status=present|absent|review&term=), the counts for the status chips, and the
// subject and semester choices.
async function studentHistory(request: Request) {
  const guard = await mobileUser("student");
  if (guard.response) return guard.response;
  const { user } = guard;
  const search = searchOf(request);
  const page = pageOf(search);
  const range = parseDayRange(search.get("from") ?? undefined, search.get("to") ?? undefined);
  const subjectId = text(search, "subject");
  const status = parseHistoryStatus(search.get("status"));
  const semesters = await getStudentSemesters(user);
  // Only the student's own semesters can be chosen; anything else is ignored.
  const semester = semesters.find((option) => option.id === search.get("term")) ?? null;
  const history = await getStudentAttendance(user, page, range, subjectId, { status, termId: semester?.id ?? null });
  return NextResponse.json({
    rows: history.rows,
    rowTotal: history.rowTotal,
    page,
    pageSize: 50,
    statusCounts: history.statusCounts,
    subjects: history.subjects,
    semesters,
    semester,
    range,
    timezone: history.timezone,
  }, noStore);
}

export const GET = withApiGuard(studentHistory, { limit: 60 });
