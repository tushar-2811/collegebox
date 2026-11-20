import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getProgramSubjects, getTeacherClassOptions, getTeacherRecentClasses, getTeacherToday } from "@/lib/data/live";
import { withApiGuard } from "@/lib/security/api-guard";

// The mobile app's teacher home: today's sessions, the classes and subjects they can start attendance for, and their
// recent picks for one-tap starts. The same data the web teacher home and start page use.
async function teacherHome() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  if (user.role !== "teacher" || !user.onboardingComplete) return NextResponse.json({ error: "Only teachers have this home." }, { status: 403 });
  const [today, classOptions, subjects, recent] = await Promise.all([getTeacherToday(user), getTeacherClassOptions(user), getProgramSubjects(user), getTeacherRecentClasses(user)]);
  return NextResponse.json({ name: user.name, today, classOptions, subjects, recent });
}

export const GET = withApiGuard(teacherHome, { limit: 60 });
