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

  it("lets teachers change their own sessions for the whole current semester only", () => {
    expect(canReviewAttendance("teacher", "teacher", "teacher", "term-5", "term-5")).toBe(true);
    expect(canReviewAttendance("teacher", "teacher", "teacher", "term-4", "term-5")).toBe(false);
    expect(canReviewAttendance("teacher", "teacher", "teacher", "term-5", null)).toBe(false);
    expect(canReviewAttendance("teacher", "other", "teacher", "term-5", "term-5")).toBe(false);
    expect(canReviewAttendance("student", "student", "student", "term-5", "term-5")).toBe(false);
    expect(canReviewAttendance("admin", "other", "admin", "term-4", "term-5")).toBe(true);
  });
});