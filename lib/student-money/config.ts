import { z } from "zod";

// The shape of config/student-money.json: who sees the credit waitlist and the Money basics lessons, and every word
// they show. The same file can be hosted anywhere (STUDENT_MONEY_CONFIG_URL), so copy and rules change without a
// deploy. Anything that fails these checks is ignored and the bundled copy is used instead.

const when = z.iso.datetime({ offset: true }).nullable();
const institutionIds = z.array(z.string().regex(/^[a-f0-9]{24}$/, "Use the college's 24-character id")).default([]);

const audienceRules = {
  // Only these colleges (empty = every college), and never these. Hiding wins over the list.
  onlyInstitutions: institutionIds,
  hideForInstitutions: institutionIds,
  startsAt: when.default(null),
  endsAt: when.default(null),
};

export const ACCENTS = ["indigo", "berry", "mint", "sun", "sky", "coral"] as const;
export type Accent = (typeof ACCENTS)[number];

const lessonSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]{2,40}$/),
  emoji: z.string().min(1).max(8),
  accent: z.enum(ACCENTS),
  title: z.string().min(1).max(60),
  tagline: z.string().min(1).max(80),
  minutes: z.number().int().min(1).max(10),
  slides: z.array(z.object({ big: z.string().min(1).max(30), text: z.string().min(1).max(200) })).min(1).max(6),
  quiz: z.object({
    question: z.string().min(1).max(160),
    options: z.array(z.string().min(1).max(60)).min(2).max(4),
    answer: z.number().int().min(0),
    explain: z.string().min(1).max(200),
  }).refine((quiz) => quiz.answer < quiz.options.length, { message: "answer must point at one of the options", path: ["answer"] }),
});

export const studentMoneyConfigSchema = z.object({
  version: z.number().int(),
  creditWaitlist: z.object({
    enabled: z.boolean(),
    rules: z.object({
      ...audienceRules,
      minAge: z.number().int().min(0).max(100).default(18),
      // Shown to this share of students, picked by account so each student always gets the same answer.
      rolloutPercent: z.number().int().min(0).max(100).default(100),
      showOn: z.array(z.enum(["money", "profile"])).default(["money", "profile"]),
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
  moneyBasics: z.object({
    enabled: z.boolean(),
    rules: z.object({ ...audienceRules, showOnHome: z.boolean().default(true) }),
    copy: z.object({
      eyebrow: z.string().max(30),
      title: z.string().min(1).max(80),
      intro: z.string().min(1).max(240),
      homeTitle: z.string().min(1).max(40),
      homeBody: z.string().min(1).max(140),
      homeCta: z.string().min(1).max(30),
      homeCtaResume: z.string().min(1).max(30),
    }),
    coinsPerCorrect: z.number().int().min(0).max(1000),
    levels: z.array(z.object({ minCoins: z.number().int().min(0), name: z.string().min(1).max(30) })).min(1),
    lessons: z.array(lessonSchema).max(30).refine((lessons) => new Set(lessons.map((lesson) => lesson.id)).size === lessons.length, { message: "Lesson ids must be unique" }),
  }),
});

export type StudentMoneyConfig = z.infer<typeof studentMoneyConfigSchema>;
export type CreditWaitlistConfig = StudentMoneyConfig["creditWaitlist"];
export type MoneyBasicsConfig = StudentMoneyConfig["moneyBasics"];
export type MoneyLesson = MoneyBasicsConfig["lessons"][number];

export type Audience = { institutionId: string | null; userId: string; dateOfBirth: Date | null };
type AudienceRules = { onlyInstitutions: string[]; hideForInstitutions: string[]; startsAt: string | null; endsAt: string | null };

function reaches(rules: AudienceRules, audience: Audience, now: Date) {
  if (rules.startsAt && now < new Date(rules.startsAt)) return false;
  if (rules.endsAt && now >= new Date(rules.endsAt)) return false;
  const college = audience.institutionId;
  if (college && rules.hideForInstitutions.includes(college)) return false;
  if (rules.onlyInstitutions.length && (!college || !rules.onlyInstitutions.includes(college))) return false;
  return true;
}

export function ageOn(dateOfBirth: Date, now: Date) {
  let age = now.getUTCFullYear() - dateOfBirth.getUTCFullYear();
  const birthdayPassed = now.getUTCMonth() > dateOfBirth.getUTCMonth() || (now.getUTCMonth() === dateOfBirth.getUTCMonth() && now.getUTCDate() >= dateOfBirth.getUTCDate());
  if (!birthdayPassed) age -= 1;
  return age;
}

// A stable 0–99 bucket per account, so a 20% rollout always shows the card to the same students.
export function rolloutBucket(userId: string) {
  let hash = 2166136261;
  for (const character of userId) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
  return (hash >>> 0) % 100;
}

// Whether the student may see (and join) the waitlist. No date of birth means no card while an age limit is set.
export function waitlistOpenTo(config: CreditWaitlistConfig, audience: Audience, now = new Date()) {
  if (!config.enabled || !reaches(config.rules, audience, now)) return false;
  if (config.rules.minAge > 0 && (!audience.dateOfBirth || ageOn(audience.dateOfBirth, now) < config.rules.minAge)) return false;
  return rolloutBucket(audience.userId) < config.rules.rolloutPercent;
}

export function moneyBasicsOpenTo(config: MoneyBasicsConfig, audience: Audience, now = new Date()) {
  return config.enabled && config.lessons.length > 0 && reaches(config.rules, audience, now);
}

export function levelFor(levels: MoneyBasicsConfig["levels"], coins: number) {
  const sorted = [...levels].sort((first, second) => first.minCoins - second.minCoins);
  const index = sorted.reduce((found, level, position) => (coins >= level.minCoins ? position : found), 0);
  return { current: sorted[index], next: sorted[index + 1] ?? null };
}
