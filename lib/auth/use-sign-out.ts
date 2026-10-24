"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { clearFirebaseIdentity } from "@/lib/firebase/client";

// Shared sign-out: shows progress immediately and stays "signing out" until the sign-in page replaces this one.
export function useSignOut() {
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function signOut() {
    if (signingOut) return;
    setSigningOut(true);
    setError(null);
    try {
      const response = await fetch("/api/v1/auth/session", { method: "DELETE" });
      if (!response.ok) throw new Error("SIGN_OUT_FAILED");
      await clearFirebaseIdentity();
      router.replace("/sign-in");
      router.refresh();
    } catch {
      setError("Couldn't sign out. Check your connection and try again.");
      setSigningOut(false);
    }
  }

  return { signOut, signingOut, error };
}
