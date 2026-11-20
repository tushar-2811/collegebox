import { NextResponse } from "next/server";
import { getStudentAttendance } from "@/lib/data/live";
import { getStudentMonth } from "@/lib/data/student-calendar";
import { parseMonth, today } from "@/lib/domain/date-range";
import { mobileUser, noStore, searchOf, text } from "@/lib/mobile/api";
import { withApiGuard } from "@/lib/security/api-guard";

// The History calendar: one month (?month=YYYY-MM, default this month), optionally for one subject (?subject=), as
// the website's calendar view shows it. Days map to that day's classes.
async function studentCalendar(request: Request) {
  const guard = await mobileUser("student");
  if (guard.response) return guard.response;
  const { user } = guard;
  const search = searchOf(request);
  const subjectId = text(search, "subject");
  // The first history page also gives the college timezone and the subject choices.
  const first = await getStudentAttendance(user, 1);
  const todayValue = today(first.timezone);
  const month = parseMonth(search.get("month") ?? undefined, todayValue);
  const days = await getStudentMonth(user, month, subjectId);
  return NextResponse.json({ month, today: todayValue, days, subjects: first.subjects, hasHistory: first.rowTotal > 0 }, noStore);
}

export const GET = withApiGuard(studentCalendar, { limit: 60 });
