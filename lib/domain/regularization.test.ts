import { describe, expect, it } from "vitest";
import { canRequestRegularization, nextAttempt, regularizedReason } from "./regularization";

const base = { recordStatus: "ABSENT" as const, sessionState: "CLOSED" as const, sessionTermId: "term-1", currentTermId: "term-1", previous: [] };

describe("regularization eligibility", () => {
  it("allows a first request for an absent record in the current semester", () => {
    expect(canRequestRegularization(base)).toEqual({ ok: true, attempt: 1 });
  });

  it("rejects records that are not absent or sessions still open", () => {
    expect(canRequestRegularization({ ...base, recordStatus: "PRESENT_VERIFIED" })).toEqual({ ok: false, reason: "NOT_ABSENT" });
    expect(canRequestRegularization({ ...base, sessionState: "OPEN" })).toEqual({ ok: false, reason: "SESSION_OPEN" });
  });

  it("limits requests to the current semester", () => {
    expect(canRequestRegularization({ ...base, currentTermId: "term-2" })).toEqual({ ok: false, reason: "NOT_CURRENT_TERM" });
    expect(canRequestRegularization({ ...base, currentTermId: null })).toEqual({ ok: false, reason: "NOT_CURRENT_TERM" });
  });

  it("allows one resubmission after a rejection, then stops", () => {
    expect(canRequestRegularization({ ...base, previous: [{ attempt: 1, status: "PENDING" }] })).toEqual({ ok: false, reason: "PENDING_EXISTS" });
    expect(canRequestRegularization({ ...base, previous: [{ attempt: 1, status: "REJECTED" }] })).toEqual({ ok: true, attempt: 2 });
    expect(canRequestRegularization({ ...base, previous: [{ attempt: 1, status: "REJECTED" }, { attempt: 2, status: "REJECTED" }] })).toEqual({ ok: false, reason: "NO_ATTEMPTS_LEFT" });
    expect(canRequestRegularization({ ...base, recordStatus: "PRESENT_MANUAL", previous: [{ attempt: 1, status: "APPROVED" }] })).toEqual({ ok: false, reason: "ALREADY_APPROVED" });
  });

  it("counts closed requests as used attempts", () => {
    expect(nextAttempt([{ attempt: 1, status: "CLOSED" }])).toBe(2);
    expect(nextAttempt([{ attempt: 2, status: "CLOSED" }])).toBeNull();
  });
});

describe("regularized reason", () => {
  it("prefixes and collapses whitespace", () => {
    expect(regularizedReason("  Phone   died \n in class ")).toBe("Regularized: Phone died in class");
  });

  it("fits the 200-character record reason limit", () => {
    const reason = regularizedReason("x".repeat(500));
    expect(reason).toHaveLength(200);
    expect(reason.endsWith("…")).toBe(true);
  });
});
