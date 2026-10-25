import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getFirebaseAdminAuth } from "@/lib/firebase/admin";
import { isFirebaseAdminConfigured } from "@/lib/env";
import { dashboardFor, SESSION_COOKIE, SESSION_MAX_AGE_SECONDS, upsertUserFromFirebase } from "@/lib/auth/session";
import { NotInvitedError } from "@/lib/auth/access";
import { NOT_INVITED_CODE } from "@/lib/auth/invite-only";
import { StaffInviteError } from "@/lib/auth/staff-invites";
import { withApiGuard } from "@/lib/security/api-guard";

const bodySchema = z.object({ idToken: z.string().min(1), inviteToken: z.string().optional() });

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
    if (Date.now() - decoded.auth_time * 1000 > 5 * 60_000) return NextResponse.json({ error: "Sign in with Google again to create a fresh session." }, { status: 403 });
    if (!decoded.email_verified || decoded.firebase.sign_in_provider !== "google.com") {
      return NextResponse.json({ error: "Use a verified Google account." }, { status: 403 });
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
    if (error instanceof NotInvitedError) return NextResponse.json({ error: error.message, code: NOT_INVITED_CODE }, { status: 403 });
    if (error instanceof StaffInviteError) return NextResponse.json({ error: error.message }, { status: error.status });
    return NextResponse.json({ error: "Google sign-in could not be verified." }, { status: 401 });
  }
}

async function clearSession() {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE);
  return NextResponse.json({ ok: true });
}

export const POST = withApiGuard(createSession, { limit: 10 });
export const DELETE = withApiGuard(clearSession, { skipRateLimit: true });
