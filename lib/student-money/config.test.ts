import { describe, expect, it } from "vitest";
import bundled from "@/config/student-money.json";
import { ageOn, creditFaqWithSupportEmail, creditPageFaqForDisplay, rolloutBucket, showWaitlistOn, studentMoneyConfigSchema, waitlistOpenTo, type Audience } from "./config";

const config = studentMoneyConfigSchema.parse(bundled);
const now = new Date("2026-11-09T06:00:00Z");
const college = "64b7f0c2a1b2c3d4e5f60718";
const adult: Audience = { institutionId: college, userId: "6650aaaabbbbccccddddeeee", dateOfBirth: new Date("2005-03-01T00:00:00Z") };

function withWaitlist(rules: Partial<typeof config.creditWaitlist.rules>, enabled = true) {
  return { ...config.creditWaitlist, enabled, rules: { ...config.creditWaitlist.rules, ...rules } };
}

describe("credit waitlist config", () => {
  it("ships a valid bundled config", () => {
    expect(config.creditWaitlist.banner.title.length).toBeGreaterThan(0);
    expect(config.creditWaitlist.page.problem.loop).toHaveLength(3);
    expect(config.creditWaitlist.page.faq.items.at(-1)).toEqual({
      q: "Changed your mind?",
      a: "Email {supportEmail} and we'll remove you from the waitlist.",
    });
  });

  it("fills the support address in the waitlist removal FAQ", () => {
    const faq = config.creditWaitlist.page.faq.items;
    expect(creditFaqWithSupportEmail(faq, undefined)).toHaveLength(faq.length - 1);
    expect(creditFaqWithSupportEmail(faq, "support@collegebox.example").at(-1)).toEqual({
      q: "Changed your mind?",
      a: "Email support@collegebox.example and we'll remove you from the waitlist.",
    });
  });

  it("omits the first FAQ from the credit landing page", () => {
    const faq = config.creditWaitlist.page.faq.items;
    const displayed = creditPageFaqForDisplay(faq, "support@collegebox.example");
    expect(displayed).toHaveLength(faq.length - 1);
    expect(displayed[0]).toEqual(faq[1]);
  });

  it("ignores retired keys and places instead of rejecting the file", () => {
    const older = { ...structuredClone(bundled), moneyBasics: { enabled: true, lessons: [] } };
    older.creditWaitlist.rules.showOn = ["money", "profile"];
    const parsed = studentMoneyConfigSchema.safeParse(older);
    expect(parsed.success).toBe(true);
    expect(parsed.data?.creditWaitlist.rules.showOn).toEqual(["profile"]);
  });

  it("rejects a file in the old card shape, so the bundled copy is used instead", () => {
    const old: Record<string, unknown> = { ...structuredClone(bundled).creditWaitlist, copy: { title: "Old card" } };
    delete old.banner;
    delete old.page;
    expect(studentMoneyConfigSchema.safeParse({ version: 1, creditWaitlist: old }).success).toBe(false);
  });

  it("rejects an icon the screen doesn't know", () => {
    const broken = structuredClone(bundled);
    (broken.creditWaitlist.page.perks.items[0] as { icon: string }).icon = "rocket";
    expect(studentMoneyConfigSchema.safeParse(broken).success).toBe(false);
  });

  it("counts age by birthday", () => {
    const dateOfBirth = new Date("2008-11-10T00:00:00Z");
    expect(ageOn(dateOfBirth, now)).toBe(17);
    expect(ageOn(dateOfBirth, new Date("2026-11-10T00:00:00Z"))).toBe(18);
  });

  it("hides the banner from minors and from students without a date of birth", () => {
    expect(waitlistOpenTo(config.creditWaitlist, adult, now)).toBe(true);
    expect(waitlistOpenTo(config.creditWaitlist, { ...adult, dateOfBirth: new Date("2009-01-01T00:00:00Z") }, now)).toBe(false);
    expect(waitlistOpenTo(config.creditWaitlist, { ...adult, dateOfBirth: null }, now)).toBe(false);
    expect(waitlistOpenTo(withWaitlist({ minAge: 0 }), { ...adult, dateOfBirth: null }, now)).toBe(true);
  });

  it("follows the college lists, dates and the on/off switch", () => {
    expect(waitlistOpenTo(withWaitlist({}, false), adult, now)).toBe(false);
    expect(waitlistOpenTo(withWaitlist({ hideForInstitutions: [college] }), adult, now)).toBe(false);
    expect(waitlistOpenTo(withWaitlist({ onlyInstitutions: ["111111111111111111111111"] }), adult, now)).toBe(false);
    expect(waitlistOpenTo(withWaitlist({ onlyInstitutions: [college] }), adult, now)).toBe(true);
    expect(waitlistOpenTo(withWaitlist({ startsAt: "2026-12-01T00:00:00+05:30" }), adult, now)).toBe(false);
    expect(waitlistOpenTo(withWaitlist({ endsAt: "2026-11-01T00:00:00+05:30" }), adult, now)).toBe(false);
  });

  it("shows the banner only on the pages the config lists", () => {
    expect(showWaitlistOn("home", withWaitlist({ showOn: ["profile"] }), adult, now)).toBe(false);
    expect(showWaitlistOn("profile", withWaitlist({ showOn: ["profile"] }), adult, now)).toBe(true);
    expect(showWaitlistOn("home", config.creditWaitlist, adult, now)).toBe(true);
  });

  it("rolls out to a stable share of students", () => {
    expect(rolloutBucket(adult.userId)).toBe(rolloutBucket(adult.userId));
    expect(waitlistOpenTo(withWaitlist({ rolloutPercent: 0 }), adult, now)).toBe(false);
    const ids = Array.from({ length: 1000 }, (_, index) => index.toString(16).padStart(24, "0"));
    const shown = ids.filter((userId) => waitlistOpenTo(withWaitlist({ rolloutPercent: 30 }), { ...adult, userId }, now)).length;
    expect(shown).toBeGreaterThan(220);
    expect(shown).toBeLessThan(380);
  });
});
