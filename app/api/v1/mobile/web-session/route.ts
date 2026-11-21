import { NextResponse } from "next/server";
import { bearerToken, getCurrentUser, SESSION_COOKIE } from "@/lib/auth/session";
import { getFirebaseAdminAuth } from "@/lib/firebase/admin";
import { withApiGuard } from "@/lib/security/api-guard";

// Pages the mobile app shows from the website in a web view, rather than rebuilding them natively.
const WEB_PAGES = new Set(["/student/credit", "/student/credit/magic-pay"]);
// Short: the web view only needs it while the page is open, and the app asks again each time.
const WEB_SESSION_SECONDS = 60 * 60;

// The app's web view opens this with its Firebase ID token as a bearer header. It gets a short-lived website
// session cookie for the same account and is redirected to the page, so the website's own page (and its loader)
// works inside the app. Only pages listed above can be opened this way.
async function openWebPage(request: Request) {
  const to = new URL(request.url).searchParams.get("to") ?? "";
  if (!WEB_PAGES.has(to)) return NextResponse.json({ error: "This page can't be opened from the app." }, { status: 400 });
  const idToken = bearerToken(request.headers.get("authorization"));
  if (!idToken) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const user = await getCurrentUser();
  if (!user || user.role !== "student" || !user.onboardingComplete) return NextResponse.json({ error: "Only students can open this page." }, { status: 403 });
  const cookie = await getFirebaseAdminAuth().createSessionCookie(idToken, { expiresIn: WEB_SESSION_SECONDS * 1000 });
  const response = NextResponse.redirect(new URL(to, request.url), 303);
  response.cookies.set(SESSION_COOKIE, cookie, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: WEB_SESSION_SECONDS });
  return response;
}

export const GET = withApiGuard(openWebPage, { limit: 20 });
