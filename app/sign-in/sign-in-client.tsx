"use client";

import { ArrowLeft, LoaderCircle } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Wordmark } from "@/components/wordmark";
import { firebaseAuthErrorMessage } from "@/lib/firebase/auth-errors";
import { establishGoogleSession, isFirebaseClientConfigured, pendingGoogleRedirect, startGoogleSignIn } from "@/lib/firebase/client";

export function SignInClient() {
  const router = useRouter();
  const [state, setState] = useState<"idle" | "google">("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const redirectHandled = useRef(false);
  useEffect(() => {
    let active = true;
    if (isFirebaseClientConfigured) void pendingGoogleRedirect().then(async (result) => {
      if (!result || !active || redirectHandled.current) return;
      redirectHandled.current = true; setState("google");
      router.push(await establishGoogleSession(result)); router.refresh();
    }).catch((error: unknown) => { if (active) { setErrorMessage(firebaseAuthErrorMessage(error)); setState("idle"); } });
    return () => { active = false; };
  }, [router]);

  async function signIn() {
    if (!isFirebaseClientConfigured) return;
    setState("google");
    setErrorMessage(null);
    try {
      const result = await startGoogleSignIn();
      if (!result) return;
      router.push(await establishGoogleSession(result));
      router.refresh();
    } catch (error) {
      setErrorMessage(firebaseAuthErrorMessage(error));
      setState("idle");
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-card">
        <Link className="back-link" href="/"><ArrowLeft size={16} /> Back home</Link>
        <Wordmark />
        <div className="auth-copy">
          <span className="eyebrow">Welcome to class</span>
          <h1 className="display-type">Attendance starts here.</h1>
          <p>Use your college Google account. Your role and class access are controlled by your college.</p>
        </div>

        {isFirebaseClientConfigured ? (
          <Button size="large" onClick={signIn} disabled={state !== "idle"}>
            {state === "google" ? <LoaderCircle className="spin" size={19} /> : <span className="google-g">G</span>}
            Continue with Google
          </Button>
        ) : (
          <div className="info-panel warning">
            <h3>Google sign-in is unavailable</h3>
            <p>Add the Firebase browser configuration to the local environment before signing in.</p>
          </div>
        )}

        {errorMessage ? <div className="info-panel danger" role="alert"><h3>Sign-in could not start</h3><p>{errorMessage}</p></div> : null}

        <p className="legal-copy">By continuing, you agree to the <Link href="/terms">terms of use</Link> and acknowledge the <Link href="/privacy">privacy notice</Link>. Location is requested only during attendance actions.</p>
      </section>
    </main>
  );
}
