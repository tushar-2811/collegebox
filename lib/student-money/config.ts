import { z } from "zod";

// The shape of config/student-money.json: who sees the first-credit-line waitlist banner, where, and every word it
// shows. The same file can be hosted anywhere (STUDENT_MONEY_CONFIG_URL), so copy and rules change without a deploy.
// Anything that fails these checks is ignored and the bundled copy is used instead. Keys this app no longer uses
// (such as an old "moneyBasics" section) are simply ignored.

const when = z.iso.datetime({ offset: true }).nullable();
const institutionIds = z.array(z.string().regex(/^[a-f0-9]{24}$/, "Use the college's 24-character id")).default([]);

export const WAITLIST_PLACES = ["home", "profile"] as const;
export type WaitlistPlace = (typeof WAITLIST_PLACES)[number];
const isPlace = (value: string): value is WaitlistPlace => (WAITLIST_PLACES as readonly string[]).includes(value);

export const studentMoneyConfigSchema = z.object({
  version: z.number().int(),
  creditWaitlist: z.object({
    enabled: z.boolean(),
    rules: z.object({
      // Only these colleges (empty = every college), and never these. Hiding wins over the list.
      onlyInstitutions: institutionIds,
      hideForInstitutions: institutionIds,
      startsAt: when.default(null),
      endsAt: when.default(null),
      minAge: z.number().int().min(0).max(100).default(18),
      // Shown to this share of students, picked by account so each student always gets the same answer.
      rolloutPercent: z.number().int().min(0).max(100).default(100),
      // Where the banner appears. Unknown places are dropped rather than rejecting the whole file.
      showOn: z.array(z.string()).default(["home", "profile"]).transform((places) => places.filter(isPlace)),
    }),
    // Saved with each sign-up. Change it whenever the consent wording changes.
    consentVersion: z.string().min(1).max(40),
    copy: z.object({
      badge: z.string().max(30),
      title: z.string().min(1).max(60),
      body: z.string().min(1).max(240),
      points: z.array(z.string().min(1).max(70)).max(4),
      consent: z.string().min(1).max(300),
      joinLabel: z.string().min(1).max(30),
      joinedTitle: z.string().min(1).max(60),
      joinedBody: z.string().min(1).max(200),
      leaveLabel: z.string().min(1).max(30),
    }),
  }),
});

export type StudentMoneyConfig = z.infer<typeof studentMoneyConfigSchema>;
export type CreditWaitlistConfig = StudentMoneyConfig["creditWaitlist"];

export type Audience = { institutionId: string | null; userId: string; dateOfBirth: Date | null };

export function ageOn(dateOfBirth: Date, now: Date) {
  let age = now.getUTCFullYear() - dateOfBirth.getUTCFullYear();
  const birthdayPassed = now.getUTCMonth() > dateOfBirth.getUTCMonth() || (now.getUTCMonth() === dateOfBirth.getUTCMonth() && now.getUTCDate() >= dateOfBirth.getUTCDate());
  if (!birthdayPassed) age -= 1;
  return age;
}

// A stable 0–99 bucket per account, so a 20% rollout always shows the banner to the same students.
export function rolloutBucket(userId: string) {
  let hash = 2166136261;
  for (const character of userId) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
  return (hash >>> 0) % 100;
}

// Whether the student may see (and join) the waitlist. No date of birth means no banner while an age limit is set.
export function waitlistOpenTo(config: CreditWaitlistConfig, audience: Audience, now = new Date()) {
  const rules = config.rules;
  if (!config.enabled) return false;
  if (rules.startsAt && now < new Date(rules.startsAt)) return false;
  if (rules.endsAt && now >= new Date(rules.endsAt)) return false;
  const college = audience.institutionId;
  if (college && rules.hideForInstitutions.includes(college)) return false;
  if (rules.onlyInstitutions.length && (!college || !rules.onlyInstitutions.includes(college))) return false;
  if (rules.minAge > 0 && (!audience.dateOfBirth || ageOn(audience.dateOfBirth, now) < rules.minAge)) return false;
  return rolloutBucket(audience.userId) < rules.rolloutPercent;
}

// Whether the banner belongs on this page for this student.
export function showWaitlistOn(place: WaitlistPlace, config: CreditWaitlistConfig, audience: Audience, now = new Date()) {
  return config.rules.showOn.includes(place) && waitlistOpenTo(config, audience, now);
}
