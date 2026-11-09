import { ObjectId } from "mongodb";
import bundled from "@/config/student-money.json";
import type { AppUser } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db/mongodb";
import { collections } from "@/lib/db/models";
import { serverEnv } from "@/lib/env";
import { studentMoneyConfigSchema, type Audience, type StudentMoneyConfig } from "./config";

// The copy shipped with the app. It must always be valid; the config test checks it.
export const bundledStudentMoneyConfig: StudentMoneyConfig = studentMoneyConfigSchema.parse(bundled);

// How long a hosted config is reused before it's fetched again.
const REFRESH_SECONDS = 300;

// The hosted config when STUDENT_MONEY_CONFIG_URL is set and reachable and valid, otherwise the bundled copy. A bad
// edit to the hosted file therefore never breaks a page: students keep seeing the last good bundled version.
export async function getStudentMoneyConfig(): Promise<StudentMoneyConfig> {
  const url = serverEnv.STUDENT_MONEY_CONFIG_URL;
  if (!url) return bundledStudentMoneyConfig;
  try {
    const response = await fetch(url, { next: { revalidate: REFRESH_SECONDS }, signal: AbortSignal.timeout(2500) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const parsed = studentMoneyConfigSchema.safeParse(await response.json());
    if (parsed.success) return parsed.data;
    console.warn("Hosted student-money config is invalid; using the bundled copy.", parsed.error.issues.slice(0, 3));
  } catch (error) {
    console.warn("Hosted student-money config could not be loaded; using the bundled copy.", error instanceof Error ? error.message : error);
  }
  return bundledStudentMoneyConfig;
}

// What the config rules need to know about a student: their college, account and date of birth.
export async function studentAudience(user: AppUser): Promise<Audience> {
  const institutionId = user.activeInstitutionId;
  if (!institutionId) return { institutionId: null, userId: user.id, dateOfBirth: null };
  const membership = await collections(await getDatabase()).memberships.findOne(
    { institutionId: new ObjectId(institutionId), userId: new ObjectId(user.id), role: "student", status: "APPROVED" },
    { projection: { "studentProfile.dateOfBirth": 1 } },
  );
  return { institutionId, userId: user.id, dateOfBirth: membership?.studentProfile?.dateOfBirth ?? null };
}

export async function onCreditWaitlist(userId: string) {
  const entry = await collections(await getDatabase()).creditWaitlist.findOne({ userId: new ObjectId(userId) }, { projection: { status: 1 } });
  return entry?.status === "JOINED";
}
