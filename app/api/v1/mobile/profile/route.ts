import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getUserContext } from "@/lib/data/live";
import { noStore } from "@/lib/mobile/api";
import { withApiGuard } from "@/lib/security/api-guard";

// The signed-in user's profile details, as the website's /{role}/profile shows them: for teachers their designation,
// employee ID and phone; for students their class placement. Read-only: the college keeps these.
async function profile() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const context = await getUserContext(user);
  return NextResponse.json({ name: user.name, email: user.email, role: user.role, institution: context.institutionName, detail: context.detail, context: context.context, profile: context.profile }, noStore);
}

export const GET = withApiGuard(profile, { limit: 60 });
