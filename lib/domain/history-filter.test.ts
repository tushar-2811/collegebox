import { describe, expect, it } from "vitest";
import { historyStatusCounts, parseHistoryStatus } from "./history-filter";

describe("history status filter", () => {
  it("accepts only the known filters", () => {
    expect(parseHistoryStatus("present")).toBe("present");
    expect(parseHistoryStatus("review")).toBe("review");
    expect(parseHistoryStatus("PRESENT")).toBeNull();
    expect(parseHistoryStatus(["absent"])).toBeNull();
  });

  it("counts each chip the way the home tiles do", () => {
    expect(historyStatusCounts([{ _id: "PRESENT_VERIFIED", n: 20 }, { _id: "PRESENT_MANUAL", n: 3 }, { _id: "ABSENT", n: 5 }, { _id: "PRESENT_UNVERIFIED", n: 2 }])).toEqual({ all: 30, present: 23, absent: 5, review: 2 });
    expect(historyStatusCounts([])).toEqual({ all: 0, present: 0, absent: 0, review: 0 });
  });
});
