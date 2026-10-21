const authErrorMessages: Record<string, string> = {
  "auth/configuration-not-found":
    "Firebase Authentication is not initialized for this project. In Firebase Console, open Authentication, click Get started, then enable Google as a sign-in provider.",
  "auth/operation-not-allowed":
    "Google sign-in is disabled for this Firebase project. Enable Google under Authentication → Sign-in method.",
  "auth/unauthorized-domain":
    "This hostname is not authorized in Firebase Authentication. Add localhost and your deployed domain under Authentication → Settings → Authorized domains.",
  "auth/popup-blocked":
    "Your browser blocked the Google sign-in window. Allow popups for this site and try again.",
  "auth/popup-closed-by-user":
    "The Google sign-in window was closed before sign-in finished.",
  "auth/cancelled-popup-request":
    "Another Google sign-in attempt was already open. Close it and try again.",
  "auth/network-request-failed":
    "Firebase could not be reached. Check your internet connection and try again.",
};

export function firebaseAuthErrorMessage(error: unknown) {
  const candidate = error as { code?: unknown; message?: unknown } | null;
  const code = typeof candidate?.code === "string" ? candidate.code : null;
  if (code && authErrorMessages[code]) return authErrorMessages[code];
  if (typeof candidate?.message === "string" && candidate.message.length > 0) {
    return candidate.message;
  }
  return "Google sign-in failed. Try again, then check the Firebase Authentication configuration.";
}

