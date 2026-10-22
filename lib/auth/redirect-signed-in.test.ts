import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AppUser } from "@/lib/auth/session";

const mocks = vi.hoisted(() => ({ user: null as AppUser | null, redirect: vi.fn((path: string) => { throw new Error(`REDIRECT:${path}`); }) }));
vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/lib/auth/session", async () => {
  const { onboardingDestination } = await import("@/lib/domain/onboarding");
  return { getCurrentUser: vi.fn(async () => mocks.user), dashboardFor: onboardingDestination };
});

import { redirectSignedInUser } from "./redirect-signed-in";

function user(overrides: Partial<AppUser>): AppUser {
  return { id: "u1", firebaseUid: "f1", email: "a@b.example", name: "User", avatarUrl: null, role: "student", onboardingComplete: true, activeInstitutionId: "i1", membershipStatus: "APPROVED", ...overrides };
}

describe("redirectSignedInUser", () => {
  beforeEach(() => { mocks.redirect.mockClear(); mocks.user = null; });

  it("does nothing for visitors without a valid session", async () => {
    await expect(redirectSignedInUser()).resolves.toBeUndefined();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("sends onboarded users to their role dashboard", async () => {
    mocks.user = user({ role: "teacher" });
    await expect(redirectSignedInUser()).rejects.toThrow("REDIRECT:/teacher");
    mocks.user = user({ role: "admin" });
    await expect(redirectSignedInUser()).rejects.toThrow("REDIRECT:/admin");
  });

  it("sends users mid-setup to their onboarding step", async () => {
    mocks.user = user({ onboardingComplete: false, membershipStatus: "PENDING", activeInstitutionId: null });
    await expect(redirectSignedInUser()).rejects.toThrow("REDIRECT:/onboarding");
  });

  it("sends platform operators without a college to platform operations", async () => {
    mocks.user = user({ onboardingComplete: false, membershipStatus: null, activeInstitutionId: null, isPlatformOperator: true });
    await expect(redirectSignedInUser()).rejects.toThrow("REDIRECT:/platform");
  });
});
