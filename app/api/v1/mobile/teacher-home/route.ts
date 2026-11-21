import { NextResponse } from "next/server";
import { getProgramSubjects, getTeacherClassOptions, getTeacherRecentClasses, getTeacherSessionCounts, getTeacherSessionList, getTeacherToday, getUserContext } from "@/lib/data/live";
import { countPendingRegularizations } from "@/lib/data/regularization";
import { getTeacherOpenSession } from "@/lib/data/teacher-open-session";
import { parseDayRange } from "@/lib/domain/date-range";
import { mobileUser, noStore, searchOf } from "@/lib/mobile/api";
import { sessionRow } from "@/lib/mobile/sessions";
import { withApiGuard } from "@/lib/security/api-guard";

// The app's teacher home and Start screen, the same data as the website's /teacher and /teacher/start: today's
// sessions, totals, waiting requests, recent sessions (optionally ?from=&to=), the running session, and the classes,
// subjects and recent picks for starting one.
async function teacherHome(request: Request) {
  const guard = await mobileUser("teacher");
  if (guard.response) return guard.response;
  const { user } = guard;
  const search = searchOf(request);
  const range = parseDayRange(search.get("from") ?? undefined, search.get("to") ?? undefined);
  const [context, today, list, counts, pendingRequests, openSession, classOptions, subjects, recent] = await Promise.all([
    getUserContext(user),
    getTeacherToday(user),
    getTeacherSessionList(user, 1, range),
    getTeacherSessionCounts(user),
    countPendingRegularizations(user),
    getTeacherOpenSession(user),
    getTeacherClassOptions(user),
    getProgramSubjects(user),
    getTeacherRecentClasses(user),
  ]);
  return NextResponse.json({
    name: user.name,
    context: context.context,
    today,
    counts,
    pendingRequests,
    openSession,
    sessions: list.sessions.slice(0, 8).map((session) => sessionRow(session, list.timezone)),
    range,
    timezone: list.timezone,
    classOptions,
    subjects,
    recent,
  }, noStore);
}

export const GET = withApiGuard(teacherHome, { limit: 60 });
