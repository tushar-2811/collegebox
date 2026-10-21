import { describe, expect, it } from "vitest";
import { countAttendance, csvCell, institutionDayBoundary, spreadsheetText, summaryPercentage } from "./reports";

describe("report correctness", () => {
  it("neutralizes formula-leading and control-character text", () => {
    for (const text of ["=1+1", "+1", "-1", "@SUM(A1)", "  =1+1", "\tname"]) expect(spreadsheetText(text)).toBe(`'${text}`);
    expect(spreadsheetText("Student Name")).toBe("Student Name");
    expect(csvCell('Student "Name"')).toBe('"Student ""Name"""');
  });

  it("uses India-local midnight", () => {
    expect(institutionDayBoundary("2026-09-30", "Asia/Kolkata").toISOString()).toBe("2026-09-29T18:30:00.000Z");
  });

  it("handles daylight-saving calendar-day boundaries", () => {
    const first = institutionDayBoundary("2026-03-08", "America/New_York");
    const next = institutionDayBoundary("2026-03-08", "America/New_York", true);
    expect(next.getTime() - first.getTime()).toBe(23 * 60 * 60_000);
  });

  it("excludes unresolved claims from the percentage denominator", () => {
    const totals = { total: 0, present: 0, absent: 0, unresolved: 0 };
    for (const status of ["PRESENT_VERIFIED", "PRESENT_MANUAL", "ABSENT", "PRESENT_UNVERIFIED", "NOT_MARKED"] as const) countAttendance(status, totals);
    expect(totals).toEqual({ total: 5, present: 2, absent: 1, unresolved: 2 });
    expect(summaryPercentage(totals)).toBe("66.7%");
    expect(summaryPercentage({ total: 0, present: 0, absent: 0, unresolved: 0 })).toBe("");
  });
});