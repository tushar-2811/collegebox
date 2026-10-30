import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getTeacherOpenSession } from "@/lib/data/teacher-open-session";
import { withApiGuard } from "@/lib/security/api-guard";

// The signed-in teacher's running attendance session, for the "Attendance in progress" bar on every teacher page.
async function openSession() {
  const user = await getCurrentUser();
  if (!user || user.role !== "teacher") return NextResponse.json({ session: null });
  return NextResponse.json({ session: await getTeacherOpenSession(user) });
}

export const GET = withApiGuard(openSession, { limit: 120 });
