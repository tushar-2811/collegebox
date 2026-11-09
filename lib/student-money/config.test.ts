import { describe, expect, it } from "vitest";
import bundled from "@/config/student-money.json";
import { ageOn, levelFor, moneyBasicsOpenTo, rolloutBucket, studentMoneyConfigSchema, waitlistOpenTo, type Audience } from "./config";

const config = studentMoneyConfigSchema.parse(bundled);
const now = new Date("2026-11-09T06:00:00Z");
const college = "64b7f0c2a1b2c3d4e5f60718";
const adult: Audience = { institutionId: college, userId: "6650aaaabbbbccccddddeeee", dateOfBirth: new Date("2005-03-01T00:00:00Z") };

function withWaitlist(rules: Partial<typeof config.creditWaitlist.rules>, enabled = true) {
  return { ...config.creditWaitlist, enabled, rules: { ...config.creditWaitlist.rules, ...rules } };
}

describe("student money config", () => {
  it("ships a valid bundled config", () => {
    expect(config.moneyBasics.lessons.length).toBeGreaterThan(0);
    for (const lesson of config.moneyBasics.lessons) expect(lesson.quiz.answer).toBeLessThan(lesson.quiz.options.length);
  });

  it("rejects a quiz answer that points past the options", () => {
    const broken = structuredClone(bundled);
    broken.moneyBasics.lessons[0].quiz.answer = 9;
    expect(studentMoneyConfigSchema.safeParse(broken).success).toBe(false);
  });

  it("counts age by birthday", () => {
    const dateOfBirth = new Date("2008-11-10T00:00:00Z");
    expect(ageOn(dateOfBirth, now)).toBe(17);
    expect(ageOn(dateOfBirth, new Date("2026-11-10T00:00:00Z"))).toBe(18);
  });

  it("hides the waitlist from minors and from students without a date of birth", () => {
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

  it("rolls out to a stable share of students", () => {
    expect(rolloutBucket(adult.userId)).toBe(rolloutBucket(adult.userId));
    expect(waitlistOpenTo(withWaitlist({ rolloutPercent: 0 }), adult, now)).toBe(false);
    const ids = Array.from({ length: 1000 }, (_, index) => index.toString(16).padStart(24, "0"));
    const shown = ids.filter((userId) => waitlistOpenTo(withWaitlist({ rolloutPercent: 30 }), { ...adult, userId }, now)).length;
    expect(shown).toBeGreaterThan(220);
    expect(shown).toBeLessThan(380);
  });

  it("applies the same college rules to Money basics", () => {
    expect(moneyBasicsOpenTo(config.moneyBasics, adult, now)).toBe(true);
    expect(moneyBasicsOpenTo({ ...config.moneyBasics, rules: { ...config.moneyBasics.rules, hideForInstitutions: [college] } }, adult, now)).toBe(false);
    expect(moneyBasicsOpenTo({ ...config.moneyBasics, lessons: [] }, adult, now)).toBe(false);
  });

  it("picks the level for a coin count", () => {
    expect(levelFor(config.moneyBasics.levels, 0).current.name).toBe("Rookie");
    expect(levelFor(config.moneyBasics.levels, 35)).toMatchObject({ current: { name: "Smart spender" }, next: { name: "Budget boss" } });
    expect(levelFor(config.moneyBasics.levels, 999).next).toBeNull();
  });
});
