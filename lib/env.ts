import { z } from "zod";

const serverSchema = z.object({
  MONGODB_URI: z.string().min(1).optional(),
  MONGODB_DB: z.string().default("collegebox"),
  FIREBASE_PROJECT_ID: z.string().min(1).optional(),
  FIREBASE_CLIENT_EMAIL: z.string().email().optional(),
  FIREBASE_PRIVATE_KEY: z.string().min(1).optional(),
  FIREBASE_SERVICE_ACCOUNT_PATH: z.string().min(1).optional(),
  LOCATION_ENCRYPTION_KEY: z.string().min(32).optional(),
  // Where the hosted config/student-money.json lives; without it the bundled copy is used.
  STUDENT_MONEY_CONFIG_URL: z.string().url().optional(),
});

export const serverEnv = serverSchema.parse({
  MONGODB_URI: process.env.MONGODB_URI,
  MONGODB_DB: process.env.MONGODB_DB,
  FIREBASE_PROJECT_ID: process.env.FIREBASE_PROJECT_ID,
  FIREBASE_CLIENT_EMAIL: process.env.FIREBASE_CLIENT_EMAIL,
  FIREBASE_PRIVATE_KEY: process.env.FIREBASE_PRIVATE_KEY,
  FIREBASE_SERVICE_ACCOUNT_PATH: process.env.FIREBASE_SERVICE_ACCOUNT_PATH,
  LOCATION_ENCRYPTION_KEY: process.env.LOCATION_ENCRYPTION_KEY,
  STUDENT_MONEY_CONFIG_URL: process.env.STUDENT_MONEY_CONFIG_URL || undefined,
});
export const isFirebaseAdminConfigured = Boolean(
  serverEnv.FIREBASE_SERVICE_ACCOUNT_PATH ||
    (serverEnv.FIREBASE_PROJECT_ID &&
      serverEnv.FIREBASE_CLIENT_EMAIL &&
      serverEnv.FIREBASE_PRIVATE_KEY),
);
