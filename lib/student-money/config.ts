import { z } from "zod";

// The shape of config/student-money.json: who sees the first-credit-line waitlist banner, where, and every word on
// the banner and on the "first credit line" screen it opens. The same file can be hosted anywhere
// (STUDENT_MONEY_CONFIG_URL), so copy and rules change without a deploy. Anything that fails these checks is ignored
// and the bundled copy is used instead. Keys this app no longer uses (such as an old "moneyBasics" section) are
// simply ignored.

const when = z.iso.datetime({ offset: true }).nullable();
const institutionIds = z.array(z.string().regex(/^[a-f0-9]{24}$/, "Use the college's 24-character id")).default([]);
const text = (max: number) => z.string().min(1).max(max);

export const WAITLIST_PLACES = ["home", "profile"] as const;
export type WaitlistPlace = (typeof WAITLIST_PLACES)[number];
const isPlace = (value: string): value is WaitlistPlace => (WAITLIST_PLACES as readonly string[]).includes(value);

// Icons the screen can show, by name, so the config never needs code to change one.
export const CREDIT_ICONS = ["qr", "receipt", "bell", "trending", "sparkles", "languages", "wallet", "shield", "lock", "check", "message", "scale", "eye", "landmark", "gauge", "fingerprint", "cpu", "store", "car", "train", "ticket", "smartphone", "scanface", "hand", "snowflake", "zap"] as const;
export type CreditIcon = (typeof CREDIT_ICONS)[number];
const icon = z.enum(CREDIT_ICONS);
const section = { eyebrow: text(40), title: text(80) };

const pageSchema = z.object({
  hero: z.object({
    badge: text(60),
    title: text(40),
    // Shown on its own line in the sunrise gradient.
    titleAccent: text(40),
    body: text(260),
    cardLabel: text(30),
    chips: z.array(text(40)).max(3),
    // The pill on the right of the top bar, e.g. "AI-native".
    topbarTag: text(20),
    // The line under the intro that types out what the AI will do, one phrase after another: "<aiLabel> <phrase>".
    aiLabel: text(24),
    aiLines: z.array(text(48)).min(1).max(6),
  }),
  join: z.object({
    label: text(30),
    consent: text(300),
    joinedTitle: text(60),
    joinedBody: text(160),
  }),
  problem: z.object({ ...section, body: text(260), loop: z.array(text(30)).length(3) }),
  steps: z.object({ ...section, items: z.array(z.object({ title: text(50), body: text(160) })).min(1).max(4) }),
  perks: z.object({ ...section, items: z.array(z.object({ icon, title: text(40), body: text(100) })).min(1).max(6) }),
  vision: z.object({
    ...section,
    body: text(300),
    // The "AI core" diagram: one core in the middle, wired to every part of the bank it runs.
    engine: z.object({ core: text(24), caption: text(90), modules: z.array(z.object({ icon, label: text(22) })).min(3).max(6) }),
    // "What makes it AI-native": the pillars under the diagram.
    pillarsTitle: text(60),
    points: z.array(z.object({ icon, title: text(40), body: text(140) })).max(4),
  }),
  // "Magic Pay": paying with your face or palm, with no phone, card or cash. A vision section with an animated kiosk.
  magicPay: z.object({
    eyebrow: text(40),
    title: text(60),
    titleAccent: text(30),
    body: text(320),
    // What you no longer need, crossed out one by one under the kiosk, then the "just you" label.
    without: z.array(text(16)).length(3),
    withYou: text(20),
    steps: z.array(z.object({ title: text(40), body: text(110) })).length(3),
    promises: z.array(text(70)).max(3),
    note: text(160),
    // The quiet link from the widget to the full Magic Pay page.
    explore: text(40),
    screen: z.object({ idle: text(30), scanning: text(30), merchant: text(20), amount: text(12), speed: text(16), chipLive: text(20) }),
  }),
  // "How we'll get there": the stages from the first credit line to the bank. The first stage is the current one.
  roadmap: z.object({ ...section, items: z.array(z.object({ when: text(20), title: text(50), body: text(200) })).min(2).max(5) }),
  trust: z.array(z.object({ icon, text: text(90) })).max(4),
  // An answer may contain {supportEmail}; that question is left out when SUPPORT_EMAIL isn't set.
  faq: z.object({ title: text(40), items: z.array(z.object({ q: text(90), a: text(300) })).max(8) }),
  closing: z.object({ title: text(40), body: text(120) }),
  disclaimer: text(400),
});

// The Magic Pay page (/student/credit/magic-pay): the Magic Wallet you link to your bank and pay with by face or palm.
const magicSchema = z.object({
  brandTag: text(20),
  hero: z.object({ badge: text(60), title: text(40), titleAccent: text(40), body: text(280) }),
  // The hero visual: bank accounts feeding the wallet, its balance, and payments drifting past.
  wallet: z.object({
    label: text(24),
    balance: text(14),
    topUp: text(40),
    topUpAmount: text(12),
    ready: text(30),
    banks: z.array(text(24)).length(3),
    payments: z.array(text(30)).min(1).max(4),
  }),
  places: z.object({ ...section, items: z.array(z.object({ icon, title: text(40), body: text(150), demo: text(30) })).min(2).max(4) }),
  steps: z.object({ ...section, items: z.array(z.object({ title: text(50), body: text(170) })).length(3) }),
  reach: z.object({ ...section, body: text(240), items: z.array(z.object({ icon, title: text(40), body: text(150) })).min(1).max(3) }),
  security: z.object({ ...section, items: z.array(z.object({ icon, title: text(40), body: text(150) })).min(1).max(6) }),
  faq: z.object({ title: text(40), items: z.array(z.object({ q: text(90), a: text(300) })).max(8) }),
  closing: z.object({ title: text(50), body: text(120) }),
  disclaimer: text(400),
  loader: text(50),
});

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
    // The slim banner on the student home and Profile. It's a link to the screen below; joining happens there.
    banner: z.object({
      badge: z.string().max(30),
      title: text(60),
      body: text(120),
      cta: text(30),
      joinedLabel: text(40),
    }),
    // The "first credit line" screen (/student/credit).
    page: pageSchema,
    magic: magicSchema,
  }),
});

export type StudentMoneyConfig = z.infer<typeof studentMoneyConfigSchema>;
export type CreditWaitlistConfig = StudentMoneyConfig["creditWaitlist"];
export type CreditPageCopy = CreditWaitlistConfig["page"];
export type MagicPageCopy = CreditWaitlistConfig["magic"];

export type Audience = { institutionId: string | null; userId: string; dateOfBirth: Date | null };

export function creditFaqWithSupportEmail(items: CreditPageCopy["faq"]["items"], supportEmail: string | undefined) {
  return items.flatMap((item) => {
    if (!item.a.includes("{supportEmail}")) return [item];
    if (!supportEmail) return [];
    return [{ ...item, a: item.a.replaceAll("{supportEmail}", supportEmail) }];
  });
}

export function creditPageFaqForDisplay(items: CreditPageCopy["faq"]["items"], supportEmail: string | undefined) {
  return creditFaqWithSupportEmail(items.slice(1), supportEmail);
}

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
