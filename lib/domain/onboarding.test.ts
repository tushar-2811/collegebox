import { describe, expect, it } from "vitest";
import { onboardingDestination } from "./onboarding";

describe("onboarding journeys", () => {
  it("does not assume a new account is a student", () => expect(onboardingDestination({ role: "student", onboardingComplete: false, membershipStatus: null })).toBe("/get-started"));
  it("routes invited students to their roster-bound profile", () => expect(onboardingDestination({ role: "student", onboardingComplete: false, membershipStatus: "APPROVED", activeInstitutionId: "college", studentInviteId: "invite" })).toBe("/onboarding/invited-student"));
  it("keeps pending enrollment and staff profiles on distinct journeys", () => {
    expect(onboardingDestination({ role: "student", onboardingComplete: false, membershipStatus: "PENDING" })).toBe("/onboarding");
    expect(onboardingDestination({ role: "teacher", onboardingComplete: false, membershipStatus: "APPROVED" })).toBe("/staff-onboarding");
  });
  it("separates platform access and completed college roles", () => {
    expect(onboardingDestination({ role: "student", onboardingComplete: false, isPlatformOperator: true })).toBe("/platform");
    expect(onboardingDestination({ role: "teacher", onboardingComplete: true, isPlatformOperator: true })).toBe("/teacher");
  });
});