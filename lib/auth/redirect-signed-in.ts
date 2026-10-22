import "server-only";

import { redirect } from "next/navigation";
import { dashboardFor, getCurrentUser } from "@/lib/auth/session";

// Public entry pages call this so a returning user with a valid session goes
// straight to the dashboard (or onboarding step) for their role.
export async function redirectSignedInUser() {
  const user = await getCurrentUser();
  if (user) redirect(dashboardFor(user));
}
