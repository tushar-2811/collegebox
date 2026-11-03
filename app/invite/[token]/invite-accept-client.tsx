"use client";

import { ArrowRight, LoaderCircle, ShieldCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { trackInviteOpened } from "@/lib/analytics/track";
import { firebaseAuthErrorMessage } from "@/lib/firebase/auth-errors";
import { clearFirebaseIdentity, establishGoogleSession, isFirebaseClientConfigured, pendingGoogleRedirect, startGoogleSignIn } from "@/lib/firebase/client";

export function InviteAcceptClient({
  token,
  institutionName,
  role,
  expectedEmail,
  currentEmail,
}: {
  token: string;
  institutionName: string;
  role: "student" | "teacher" | "admin";
  expectedEmail: string | null;
  currentEmail: string | null;
}) {
  const router = useRouter();
  const [state, setState] = useState<"idle" | "current" | "google">("idle");
  const [error, setError] = useState<string | null>(null);
  const redirectHandled = useRef(false);
  useEffect(() => { trackInviteOpened(token); }, [token]);
  useEffect(() => {
    let active = true;
    if (isFirebaseClientConfigured) void pendingGoogleRedirect().then(async (result) => {
      if (!result || !active || redirectHandled.current) return;
      redirectHandled.current = true; setState("google");
      router.push(await establishGoogleSession(result, token)); router.refresh();
    }).catch((failure: unknown) => { if (active) { setError(firebaseAuthErrorMessage(failure)); setState("idle"); } });
    return () => { active = false; };
  }, [router, token]);

  async function finish(response: Response) {
    const body = (await response.json().catch(() => null)) as { error?: string; redirectTo?: string } | null;
    if (!response.ok) throw new Error(body?.error ?? "This invitation could not be accepted.");
    await clearFirebaseIdentity();
    router.push(body?.redirectTo ?? "/staff-onboarding");
    router.refresh();
  }

  async function acceptCurrentAccount() {
    setState("current");
    setError(null);
    try {
      await finish(await fetch("/api/v1/staff-invites/accept", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token }),
      }));
    } catch (acceptError) {
      setError(acceptError instanceof Error ? acceptError.message : "This invitation could not be accepted.");
      setState("idle");
    }
  }

  async function acceptWithGoogle() {
    if (!isFirebaseClientConfigured) return;
    setState("google");
    setError(null);
    try {
      const result = await startGoogleSignIn();
      if (!result) return;
      router.push(await establishGoogleSession(result, token)); router.refresh();
    } catch (signInError) {
      setError(firebaseAuthErrorMessage(signInError));
      setState("idle");
    }
  }

  return <>
    <div className="invite-summary">
      <span className="invite-role-icon"><ShieldCheck aria-hidden="true" size={24} /></span>
      <div><strong>{role === "admin" ? "College administrator" : role === "teacher" ? "Teacher" : "Student"}</strong><span>{institutionName}</span></div>
    </div>
    {expectedEmail ? <div className="info-panel"><h3>Invited Google account</h3><p>{expectedEmail}</p></div> : <div className="info-panel warning"><h3>One-time administrator link</h3><p>This link is not tied to an email. Accept it only with the intended administrator&apos;s Google account.</p></div>}
    {currentEmail ? <Button size="large" onClick={acceptCurrentAccount} disabled={state !== "idle"}>{state === "current" ? <LoaderCircle className="spin" size={18} /> : <ArrowRight size={18} />} Continue as {currentEmail}</Button> : null}
    <Button size="large" variant={currentEmail ? "secondary" : "primary"} onClick={acceptWithGoogle} disabled={state !== "idle" || !isFirebaseClientConfigured}>{state === "google" ? <LoaderCircle className="spin" size={18} /> : <span className="google-g">G</span>} {currentEmail ? "Use another Google account" : "Accept with Google"}</Button>
    {!isFirebaseClientConfigured ? <div className="info-panel danger"><h3>Google sign-in is unavailable</h3><p>Firebase browser configuration is missing.</p></div> : null}
    {error ? <div className="info-panel danger" role="alert"><h3>Invitation not accepted</h3><p>{error}</p></div> : null}
    <p className="legal-copy">This one-time link expires automatically and cannot be reused after acceptance.</p>
  </>;
}
