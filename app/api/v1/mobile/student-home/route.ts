import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getStudentAttendance } from "@/lib/data/live";
import { getStudentIdCard } from "@/lib/data/student-id";
import { getStudentSemesterReport } from "@/lib/data/student-report";
import { withApiGuard } from "@/lib/security/api-guard";

// The mobile app's student home: this semester's attendance (overall and by subject), recent classes and the ID card.
// The same data the web student home renders on the server.
async function studentHome() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  if (user.role !== "student" || !user.onboardingComplete) return NextResponse.json({ error: "Only students have this home." }, { status: 403 });
  const [report, recent, card] = await Promise.all([getStudentSemesterReport(user), getStudentAttendance(user, 1), getStudentIdCard(user)]);
  return NextResponse.json({
    name: user.name,
    report: report ? { semester: report.semester, college: report.college, overall: report.overall, subjects: report.subjects.map((subject) => ({ key: subject.key, subject: subject.subject, code: subject.code, sessionType: subject.sessionType, present: subject.present, total: subject.total, percentage: subject.percentage, pendingReview: subject.pendingReview })) } : null,
    recent: recent.rows.slice(0, 8),
    card,
  });
}

export const GET = withApiGuard(studentHome, { limit: 60 });
