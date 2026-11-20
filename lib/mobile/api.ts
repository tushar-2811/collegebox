import { NextResponse } from "next/server";
import { getCurrentUser, type AppUser } from "@/lib/auth/session";
import type { UserRole } from "@/lib/domain/types";
import { showWaitlistOn, type WaitlistPlace } from "@/lib/student-money/config";
import { getStudentMoneyConfig, onCreditWaitlist, studentAudience } from "@/lib/student-money/load";

// Shared pieces for the mobile app's read-only routes (app/api/v1/mobile/*). Each route returns, as JSON, what the
// matching website page renders on the server, so the app can show the same thing.

type Guarded = { user: AppUser; response?: undefined } | { user?: undefined; response: NextResponse };

export async function mobileUser(role: Extract<UserRole, "student" | "teacher">): Promise<Guarded> {
  const user = await getCurrentUser();
  if (!user) return { response: NextResponse.json({ error: "Sign in first." }, { status: 401 }) };
  if (user.role !== role || !user.onboardingComplete) return { response: NextResponse.json({ error: role === "student" ? "Only students can open this." : "Only teachers can open this." }, { status: 403 }) };
  return { user };
}

export const searchOf = (request: Request) => new URL(request.url).searchParams;

export function text(search: URLSearchParams, name: string) {
  const value = search.get(name);
  return value && value.length <= 200 ? value : null;
}

export function pageOf(search: URLSearchParams) {
  const page = Number(search.get("page"));
  return Number.isSafeInteger(page) && page > 0 && page <= 100_000 ? page : 1;
}

export const noStore = { headers: { "cache-control": "no-store" } };

// The first-credit-line banner, when the config shows it on this page for this student.
export async function creditBanner(user: AppUser, place: WaitlistPlace) {
  const [config, audience] = await Promise.all([getStudentMoneyConfig(), studentAudience(user)]);
  const waitlist = config.creditWaitlist;
  if (!showWaitlistOn(place, waitlist, audience)) return null;
  return { banner: waitlist.banner, joined: await onCreditWaitlist(user.id) };
}
