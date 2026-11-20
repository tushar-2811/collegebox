import { NextResponse } from "next/server";
import { getTeacherSessionCounts, getTeacherSessionList } from "@/lib/data/live";
import { parseDayRange } from "@/lib/domain/date-range";
import { mobileUser, noStore, pageOf, searchOf } from "@/lib/mobile/api";
import { sessionRow } from "@/lib/mobile/sessions";
import { withApiGuard } from "@/lib/security/api-guard";

// The app's Sessions archive, as the website's /teacher/sessions: 50 a page, optionally ?from=&to=.
async function teacherSessions(request: Request) {
  const guard = await mobileUser("teacher");
  if (guard.response) return guard.response;
  const search = searchOf(request);
  const page = pageOf(search);
  const range = parseDayRange(search.get("from") ?? undefined, search.get("to") ?? undefined);
  const [list, counts] = await Promise.all([getTeacherSessionList(guard.user, page, range), getTeacherSessionCounts(guard.user)]);
  return NextResponse.json({ sessions: list.sessions.map((session) => sessionRow(session, list.timezone)), total: list.total, page, pageSize: 50, counts, range, timezone: list.timezone }, noStore);
}

export const GET = withApiGuard(teacherSessions, { limit: 60 });
