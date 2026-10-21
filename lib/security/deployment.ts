export function deploymentProblems(environment: Record<string, string | undefined> = process.env) {
  const problems: string[] = [];
  for (const name of ["MONGODB_URI", "MONGODB_DB", "NEXT_PUBLIC_FIREBASE_API_KEY", "NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN", "NEXT_PUBLIC_FIREBASE_PROJECT_ID", "NEXT_PUBLIC_FIREBASE_APP_ID"]) {
    if (!environment[name]?.trim()) problems.push(`${name} is required.`);
  }
  if (!environment.FIREBASE_PROJECT_ID || !environment.FIREBASE_CLIENT_EMAIL || !environment.FIREBASE_PRIVATE_KEY) problems.push("Hosted production requires inline Firebase Admin credentials.");
  if ((environment.LOCATION_ENCRYPTION_KEY?.length ?? 0) < 32) problems.push("LOCATION_ENCRYPTION_KEY must contain at least 32 characters.");
  if ((environment.CRON_SECRET?.length ?? 0) < 32) problems.push("CRON_SECRET must contain at least 32 characters.");
  try {
    const origin = new URL(environment.APP_BASE_URL ?? "");
    if (origin.protocol !== "https:" || origin.username || origin.password || origin.pathname !== "/" || origin.search || origin.hash || /^(localhost|127\.0\.0\.1|\[::1\])$/.test(origin.hostname)) problems.push("APP_BASE_URL must be the canonical production HTTPS origin.");
  } catch { problems.push("APP_BASE_URL must be the canonical production HTTPS origin."); }
  if (!environment.SUPPORT_EMAIL || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(environment.SUPPORT_EMAIL)) problems.push("SUPPORT_EMAIL must be a monitored contact address.");
  if (environment.PRIVACY_REVIEW_APPROVED !== "true") problems.push("Privacy notices and the college data agreement must be reviewed before production launch.");
  return problems;
}