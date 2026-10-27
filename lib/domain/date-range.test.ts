import { describe, expect, it } from "vitest";
import { dayPresets, dayRangeBounds, dayRangeLabel, parseDayRange, today } from "./date-range";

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
