import { NextResponse } from "next/server";
import { getStudentSemesterClasses } from "@/lib/data/student-classes";
import { getStudentRequests } from "@/lib/data/student-requests";
import { mobileUser, noStore } from "@/lib/mobile/api";
import { withApiGuard } from "@/lib/security/api-guard";

// The app's Regularize screen, the same data as the website's /student/regularize: this semester's classes (for the
// "New request" tab) and the student's requests with what happened to each ("My requests").
async function studentRegularize() {
  const guard = await mobileUser("student");
  if (guard.response) return guard.response;
  const [semester, mine] = await Promise.all([getStudentSemesterClasses(guard.user), getStudentRequests(guard.user)]);
  return NextResponse.json({ semester, requests: mine?.requests ?? [], timezone: mine?.timezone ?? semester?.timezone ?? "Asia/Kolkata" }, noStore);
}

export const GET = withApiGuard(studentRegularize, { limit: 60 });
