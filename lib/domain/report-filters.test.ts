import { describe, expect, it } from "vitest";
import { ObjectId } from "mongodb";
import { parseAttendanceExportFilters } from "@/lib/domain/report-filters";

describe("attendance report filters", () => {
  it("accepts and normalizes supported filters", () => {
    const programId = new ObjectId().toString();
    const result = parseAttendanceExportFilters(new URLSearchParams({
      programId,
      from: "2026-09-01",
      to: "2026-09-09",
      status: "PRESENT_VERIFIED",
      student: "  CB-104  ",
    }));
    expect(result.success).toBe(true);
    if (result.success) expect(result.data).toMatchObject({ programId, from: "2026-09-01", to: "2026-09-09", status: "PRESENT_VERIFIED", student: "CB-104" });
  });

  it("rejects invalid identifiers and reversed dates", () => {
    expect(parseAttendanceExportFilters(new URLSearchParams({ programId: "not-an-id" })).success).toBe(false);
    expect(parseAttendanceExportFilters(new URLSearchParams({ from: "2026-09-09", to: "2026-09-01" })).success).toBe(false);
  });
});
