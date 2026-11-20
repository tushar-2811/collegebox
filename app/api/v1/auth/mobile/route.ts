import { NextResponse } from "next/server";
import { z } from "zod";
import { dashboardFor, upsertUserFromFirebase } from "@/lib/auth/session";
import { NotInvitedError } from "@/lib/auth/access";
import { NOT_INVITED_CODE } from "@/lib/auth/invite-only";
import { StaffInviteError } from "@/lib/auth/staff-invites";
import { isFirebaseAdminConfigured } from "@/lib/env";
import { getFirebaseAdminAuth } from "@/lib/firebase/admin";
import { withApiGuard } from "@/lib/security/api-guard";

const bodySchema = z.object({ idToken: z.string().min(1).max(4096), inviteToken: z.string().max(200).optional() });

// Sign-in for the CollegeBox mobile app. Same rules as the web sign-in (a verified Google account, invited or already
// a member, signed in within the last few minutes), but no cookie: the app then sends its Firebase ID token as a
// bearer token on every request. Returns who the user is and where they belong.
async function signInFromApp(request: Request) {
  if (!isFirebaseAdminConfigured) return NextResponse.json({ error: "Firebase Admin is not configured." }, { status: 503 });
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "A valid Firebase ID token is required." }, { status: 400 });
  try {
    const decoded = await getFirebaseAdminAuth().verifyIdToken(parsed.data.idToken, true);
    if (Date.now() - decoded.auth_time * 1000 > 5 * 60_000) return NextResponse.json({ error: "Sign in with Google again." }, { status: 403 });
    if (!decoded.email_verified || decoded.firebase.sign_in_provider !== "google.com") return NextResponse.json({ error: "Use a verified Google account." }, { status: 403 });
    const user = await upsertUserFromFirebase(decoded, parsed.data.inviteToken);
    return NextResponse.json({ user, redirectTo: dashboardFor(user) });
  } catch (error) {
    if (error instanceof NotInvitedError) return NextResponse.json({ error: error.message, code: NOT_INVITED_CODE }, { status: 403 });
    if (error instanceof StaffInviteError) return NextResponse.json({ error: error.message }, { status: error.status });
    return NextResponse.json({ error: "Google sign-in could not be verified." }, { status: 401 });
  }
}

export const POST = withApiGuard(signInFromApp, { limit: 10, skipRateLimit: false, maxBodyBytes: 8192 });
