import { NextResponse } from "next/server";
import { dashboardFor, getCurrentUser } from "@/lib/auth/session";
import { withApiGuard } from "@/lib/security/api-guard";

// Who the mobile app is signed in as, checked on every launch: the app keeps the Firebase sign-in, but the role,
// college and onboarding state come from here so a change on the web shows up in the app.
async function me() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  return NextResponse.json({ user: { id: user.id, name: user.name, email: user.email, avatarUrl: user.avatarUrl, role: user.role, onboardingComplete: user.onboardingComplete, membershipStatus: user.membershipStatus }, redirectTo: dashboardFor(user) }, { headers: { "cache-control": "no-store" } });
}

export const GET = withApiGuard(me, { limit: 60 });
