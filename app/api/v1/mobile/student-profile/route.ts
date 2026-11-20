import { NextResponse } from "next/server";
import { getUserContext } from "@/lib/data/live";
import { listMyCorrections } from "@/lib/data/profile-corrections";
import { getStudentIdCard, studentIdAvailable } from "@/lib/data/student-id";
import { creditBanner, mobileUser, noStore } from "@/lib/mobile/api";
import { withApiGuard } from "@/lib/security/api-guard";

// The app's student Profile, the same as the website's /student/profile: the ID card (and whether its live QR can be
// issued), the student's details, their correction requests and the credit banner.
async function studentProfile() {
  const guard = await mobileUser("student");
  if (guard.response) return guard.response;
  const { user } = guard;
  const [context, card, corrections, credit] = await Promise.all([getUserContext(user), getStudentIdCard(user), listMyCorrections(user), creditBanner(user, "profile")]);
  const profile = context.profile && "rollNumber" in context.profile ? context.profile : null;
  return NextResponse.json({
    email: user.email,
    card,
    idAvailable: studentIdAvailable(),
    domain: profile?.domain ?? null,
    corrections,
    credit,
  }, noStore);
}

export const GET = withApiGuard(studentProfile, { limit: 60 });
