import { describe, expect, it } from "vitest";
import { addMonths, dayPresets, dayRangeBounds, dayRangeLabel, monthLabel, monthRange, monthWeeks, parseDayRange, parseMonth, today } from "./date-range";

describe("day range filters", () => {
  it("accepts valid days only and orders them", () => {
    expect(parseDayRange("2026-10-20", "2026-10-14")).toEqual({ from: "2026-10-14", to: "2026-10-20" });
    expect(parseDayRange("2026-02-30", ["x"])).toEqual({ from: null, to: null });
    expect(parseDayRange(undefined, "2026-10-14")).toEqual({ from: null, to: "2026-10-14" });
  });

  it("turns local days into UTC bounds for the college timezone", () => {
    const bounds = dayRangeBounds({ from: "2026-10-14", to: "2026-10-14" }, "Asia/Kolkata")!;
    expect(bounds.$gte?.toISOString()).toBe("2026-10-13T18:30:00.000Z");
    expect(bounds.$lt?.toISOString()).toBe("2026-10-14T18:30:00.000Z");
    expect(dayRangeBounds({ from: "2026-03-29", to: null }, "Europe/London")!.$gte?.toISOString()).toBe("2026-03-29T00:00:00.000Z");
    expect(dayRangeBounds({ from: "2026-07-01", to: null }, "Europe/London")!.$gte?.toISOString()).toBe("2026-06-30T23:00:00.000Z");
    expect(dayRangeBounds({ from: null, to: null }, "Asia/Kolkata")).toBeNull();
  });

  it("builds presets from the college's today", () => {
    expect(today("Asia/Kolkata", new Date("2026-10-26T20:00:00Z"))).toBe("2026-10-27");
    const presets = Object.fromEntries(dayPresets("2026-10-03").map((preset) => [preset.key, preset.range]));
    expect(presets.yesterday).toEqual({ from: "2026-10-02", to: "2026-10-02" });
    expect(presets.week).toEqual({ from: "2026-09-27", to: "2026-10-03" });
    expect(presets.month).toEqual({ from: "2026-10-01", to: "2026-10-03" });
    expect(dayRangeLabel({ from: "2026-10-14", to: "2026-10-20" })).toBe("14 Oct – 20 Oct");
  });
});

describe("calendar months", () => {
  it("reads a month, falling back to the current one", () => {
    expect(parseMonth("2026-02", "2026-10-28")).toBe("2026-02");
    expect(parseMonth("2026-13", "2026-10-28")).toBe("2026-10");
    expect(parseMonth(undefined, "2026-10-28")).toBe("2026-10");
  });

  it("moves between months and years", () => {
    expect(addMonths("2026-12", 1)).toBe("2027-01");
    expect(addMonths("2026-01", -1)).toBe("2025-12");
    expect(monthRange("2028-02")).toEqual({ from: "2028-02-01", to: "2028-02-29" });
  });

  it("lays a month out in Monday-first weeks", () => {
    // 1 Oct 2026 is a Thursday, and 31 Oct a Saturday.
    const weeks = monthWeeks("2026-10");
    expect(weeks).toHaveLength(5);
    expect(weeks[0]).toEqual([null, null, null, "2026-10-01", "2026-10-02", "2026-10-03", "2026-10-04"]);
    expect(weeks[4]).toEqual(["2026-10-26", "2026-10-27", "2026-10-28", "2026-10-29", "2026-10-30", "2026-10-31", null]);
    expect(monthLabel("2026-10")).toBe("October 2026");
  });
});
