import "server-only";

import { readFileSync } from "node:fs";
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { isFirebaseAdminConfigured, serverEnv } from "@/lib/env";

export function getFirebaseAdminAuth() {
  if (!isFirebaseAdminConfigured) {
    throw new Error("Firebase Admin environment variables are not configured.");
  }

  const serviceAccount = serverEnv.FIREBASE_SERVICE_ACCOUNT_PATH
    ? JSON.parse(readFileSync(serverEnv.FIREBASE_SERVICE_ACCOUNT_PATH, "utf8"))
    : {
        projectId: serverEnv.FIREBASE_PROJECT_ID,
        clientEmail: serverEnv.FIREBASE_CLIENT_EMAIL,
        privateKey: serverEnv.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n"),
      };

  const app =
    getApps()[0] ??
    initializeApp({
      credential: cert(serviceAccount),
    });

  return getAuth(app);
}
