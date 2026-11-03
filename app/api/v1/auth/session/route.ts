import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getFirebaseAdminAuth } from "@/lib/firebase/admin";
import { isFirebaseAdminConfigured } from "@/lib/env";
import { dashboardFor, SESSION_COOKIE, SESSION_MAX_AGE_SECONDS, upsertUserFromFirebase } from "@/lib/auth/session";
import { NotInvitedError } from "@/lib/auth/access";
import { NOT_INVITED_CODE } from "@/lib/auth/invite-only";
import { findInviteByToken, StaffInviteError } from "@/lib/auth/staff-invites";
import { countEvent } from "@/lib/analytics/funnel";
import { getDatabase } from "@/lib/db/mongodb";
import { withApiGuard } from "@/lib/security/api-guard";

const bodySchema = z.object({ idToken: z.string().min(1), inviteToken: z.string().optional() });

// Counts why a sign-in failed, against the invitation's college when there is one (a stranger has none).
async function signInFailed(inviteToken: string | undefined, reason: string, response: Response) {
  const invite = inviteToken ? await findInviteByToken(await getDatabase(), inviteToken).catch(() => null) : null;
  await countEvent({ institutionId: invite?.institutionId ?? null, event: "sign_in_failed", reason, role: invite?.role ?? null });
  return response;
}

async function createSession(request: Request) {
  if (!isFirebaseAdminConfigured) {
    return NextResponse.json({ error: "Firebase Admin is not configured." }, { status: 503 });
  }

  const parsed = bodySchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "A valid Firebase ID token is required." }, { status: 400 });
  }

  try {
    const auth = getFirebaseAdminAuth();
    const decoded = await auth.verifyIdToken(parsed.data.idToken, true);
    if (Date.now() - decoded.auth_time * 1000 > 5 * 60_000) return signInFailed(parsed.data.inviteToken, "stale_sign_in", NextResponse.json({ error: "Sign in with Google again to create a fresh session." }, { status: 403 }));
    if (!decoded.email_verified || decoded.firebase.sign_in_provider !== "google.com") {
      return signInFailed(parsed.data.inviteToken, "unverified_google_account", NextResponse.json({ error: "Use a verified Google account." }, { status: 403 }));
    }
    const user = await upsertUserFromFirebase(decoded, parsed.data.inviteToken);
    const sessionCookie = await auth.createSessionCookie(parsed.data.idToken, {
      expiresIn: SESSION_MAX_AGE_SECONDS * 1000,
    });
    const cookieStore = await cookies();
    cookieStore.set(SESSION_COOKIE, sessionCookie, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: SESSION_MAX_AGE_SECONDS,
    });
    return NextResponse.json({ ok: true, redirectTo: dashboardFor(user) });
  } catch (error) {
    if (error instanceof NotInvitedError) return signInFailed(parsed.data.inviteToken, "not_invited", NextResponse.json({ error: error.message, code: NOT_INVITED_CODE }, { status: 403 }));
    if (error instanceof StaffInviteError) return signInFailed(parsed.data.inviteToken, error.status === 403 ? "wrong_google_account" : error.status === 410 ? "invite_expired_or_used" : "invite_not_usable", NextResponse.json({ error: error.message }, { status: error.status }));
    return signInFailed(parsed.data.inviteToken, "google_not_verified", NextResponse.json({ error: "Google sign-in could not be verified." }, { status: 401 }));
  }
}

async function clearSession() {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE);
  return NextResponse.json({ ok: true });
}

export const POST = withApiGuard(createSession, { limit: 10 });
export const DELETE = withApiGuard(clearSession, { skipRateLimit: true });
