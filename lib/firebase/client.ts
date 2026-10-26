"use client";

import { getApp, getApps, initializeApp, type FirebaseApp } from "firebase/app";
import { getAuth, getRedirectResult, GoogleAuthProvider, signInWithPopup, signInWithRedirect, signOut, type Auth, type UserCredential } from "firebase/auth";

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

export const isFirebaseClientConfigured = Boolean(
  firebaseConfig.apiKey &&
    firebaseConfig.authDomain &&
    firebaseConfig.projectId &&
    firebaseConfig.appId,
);

let firebaseApp: FirebaseApp | null = null;

export function getFirebaseAuth(): Auth {
  if (!isFirebaseClientConfigured) {
    throw new Error("Firebase client environment variables are not configured.");
  }

  firebaseApp = firebaseApp ?? (getApps().length ? getApp() : initializeApp(firebaseConfig));
  return getAuth(firebaseApp);
}

export async function clearFirebaseIdentity() {
  if (isFirebaseClientConfigured) await signOut(getFirebaseAuth());
}

let redirectResult: Promise<UserCredential | null> | undefined;
export function pendingGoogleRedirect() {
  redirectResult ??= getRedirectResult(getFirebaseAuth());
  return redirectResult;
}

function googleProvider() {
  const provider = new GoogleAuthProvider();
  // Always offer the account chooser, so someone refused with one account can switch to their college account.
  provider.setCustomParameters({ prompt: "select_account" });
  return provider;
}

export async function startGoogleSignIn() {
  try { return await signInWithPopup(getFirebaseAuth(), googleProvider()); }
  catch (error) {
    const code = error && typeof error === "object" && "code" in error ? error.code : null;
    if (code !== "auth/popup-blocked" && code !== "auth/operation-not-supported-in-this-environment") throw error;
    await signInWithRedirect(getFirebaseAuth(), googleProvider());
    return null;
  }
}

export async function establishGoogleSession(result: UserCredential, inviteToken?: string) {
  const response = await fetch("/api/v1/auth/session", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ idToken: await result.user.getIdToken(), ...(inviteToken ? { inviteToken } : {}) }) });
  const body = await response.json() as { error?: string; code?: string; redirectTo?: string };
  if (!response.ok) {
    // Forget the Google identity so the next attempt can pick a different account.
    await clearFirebaseIdentity();
    throw Object.assign(new Error(body.error ?? "Google sign-in could not be completed."), { serverCode: body.code });
  }
  await clearFirebaseIdentity();
  return body.redirectTo ?? "/onboarding";
}

