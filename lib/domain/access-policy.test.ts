import { describe, expect, it } from "vitest";
import { canReviewAttendance, canSelfEnroll, membershipTransition } from "./access-policy";

describe("college access policy", () => {
  it("never self-reactivates an existing membership", () => {
    expect(canSelfEnroll(null)).toBe(true);
    for (const status of ["DEACTIVATED", "REJECTED", "PENDING", "APPROVED"] as const) expect(canSelfEnroll(status)).toBe(false);
  });

  it("requires explicit valid administrator transitions", () => {
    expect(membershipTransition("PENDING", "approve")).toBe("APPROVED");
    expect(membershipTransition("PENDING", "reject")).toBe("REJECTED");
    expect(membershipTransition("APPROVED", "deactivate")).toBe("DEACTIVATED");
    expect(membershipTransition("DEACTIVATED", "approve")).toBeNull();
    expect(membershipTransition("DEACTIVATED", "reactivate")).toBe("APPROVED");
  });

  it("limits teachers to their own session and seven-day window", () => {
    const close = new Date("2026-09-01T10:00:00Z");
    expect(canReviewAttendance("teacher", "teacher", "teacher", close, close, new Date("2026-09-08T10:00:00Z"))).toBe(true);
    expect(canReviewAttendance("teacher", "teacher", "teacher", close, close, new Date("2026-09-08T10:00:01Z"))).toBe(false);
    expect(canReviewAttendance("teacher", "other", "teacher", close, close, close)).toBe(false);
    expect(canReviewAttendance("student", "student", "student", close, close, close)).toBe(false);
    expect(canReviewAttendance("admin", "other", "admin", close, close, new Date("2026-10-01"))).toBe(true);
  });
});