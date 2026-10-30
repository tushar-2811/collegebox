import { describe, expect, it } from "vitest";
import { summarizeRequests, type RequestItem } from "./request-status";

const day = (date: number) => new Date(Date.UTC(2026, 9, date, 4, 30));
const item = (overrides: Partial<RequestItem>): RequestItem => ({ id: "x", groupId: "g", recordId: "r", status: "PENDING", attempt: 1, reason: "Was in class", decisionNote: null, createdAt: day(20), decidedAt: null, subject: "DBMS", subjectKey: "DBMS|LECTURE", kind: "Lecture", teacher: "Dr Rao", sessionDate: day(10), ...overrides });

describe("summarizeRequests", () => {
  it("gives each request one status, waiting ones first", () => {
    const summaries = summarizeRequests([
      item({ id: "a1", groupId: "a", recordId: "ra1", status: "APPROVED", decidedAt: day(21), createdAt: day(19) }),
      item({ id: "a2", groupId: "a", recordId: "ra2", status: "REJECTED", decidedAt: day(22), decisionNote: "Not in class", createdAt: day(19), sessionDate: day(8) }),
      item({ id: "b1", groupId: "b", recordId: "rb1", createdAt: day(15) }),
      item({ id: "c1", groupId: "c", recordId: "rc1", status: "REJECTED", decidedAt: day(23), decisionNote: "Bring a note", createdAt: day(22) }),
      item({ id: "d1", groupId: "d", recordId: "rd1", status: "APPROVED", decidedAt: day(24), createdAt: day(23) }),
    ]);
    expect(summaries.map((summary) => [summary.id, summary.status])).toEqual([["b", "PENDING"], ["d", "APPROVED"], ["c", "REJECTED"], ["a", "PARTLY_APPROVED"]]);
    const partly = summaries.find((summary) => summary.id === "a")!;
    expect(partly).toMatchObject({ approved: 1, declined: 1, pending: 0, notes: ["Not in class"], canAskAgain: true, decidedAt: day(22) });
    expect(partly.classes.map((entry) => entry.id)).toEqual(["a2", "a1"]);
  });

  it("stays pending while any class waits, and offers a second request only once", () => {
    const [summary] = summarizeRequests([item({ id: "1", status: "APPROVED", decidedAt: day(21) }), item({ id: "2", recordId: "r2" })]);
    expect(summary).toMatchObject({ status: "PENDING", decidedAt: null, approved: 1, pending: 1 });
    const retried = summarizeRequests([
      item({ id: "1", groupId: "first", status: "REJECTED", decidedAt: day(21) }),
      item({ id: "2", groupId: "second", attempt: 2, createdAt: day(22) }),
    ]);
    expect(retried.find((entry) => entry.id === "first")?.canAskAgain).toBe(false);
  });
});
