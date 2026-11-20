import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getStudentAttendance } from "@/lib/data/live";
import { withApiGuard } from "@/lib/security/api-guard";

// The mobile app's attendance history, one page at a time (?page=2).
async function studentHistory(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  if (user.role !== "student" || !user.onboardingComplete) return NextResponse.json({ error: "Only students have a history." }, { status: 403 });
  const page = Math.max(1, Math.min(500, Number(new URL(request.url).searchParams.get("page")) || 1));
  const history = await getStudentAttendance(user, page);
  return NextResponse.json({ rows: history.rows, rowTotal: history.rowTotal, page });
}

export const GET = withApiGuard(studentHistory, { limit: 60 });
