import { describe, expect, it } from "vitest";
import { deploymentProblems } from "./deployment";

describe("deployment configuration", () => {
  const environment = {
    MONGODB_URI: "mongodb://test", MONGODB_DB: "production", NEXT_PUBLIC_FIREBASE_API_KEY: "public", NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: "test.firebaseapp.com",
    NEXT_PUBLIC_FIREBASE_PROJECT_ID: "test", NEXT_PUBLIC_FIREBASE_APP_ID: "test", FIREBASE_PROJECT_ID: "test", FIREBASE_CLIENT_EMAIL: "admin@test.example", FIREBASE_PRIVATE_KEY: "test",
    LOCATION_ENCRYPTION_KEY: "x".repeat(32), CRON_SECRET: "y".repeat(32), APP_BASE_URL: "https://collegebox.example", SUPPORT_EMAIL: "support@collegebox.example", PRIVACY_REVIEW_APPROVED: "true",
  };
  it("accepts complete reviewed hosted configuration", () => expect(deploymentProblems(environment)).toEqual([]));
  it("rejects localhost, short secrets, and unreviewed privacy notices", () => {
    const problems = deploymentProblems({ ...environment, APP_BASE_URL: "http://localhost:3000", CRON_SECRET: "short", PRIVACY_REVIEW_APPROVED: "false" });
    expect(problems).toHaveLength(3);
    expect(problems.join(" ")).not.toContain("short");
  });
});
