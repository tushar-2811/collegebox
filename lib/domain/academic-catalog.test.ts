import { ObjectId } from "mongodb";
import { describe, expect, it } from "vitest";
import { academicCatalogSchema, mergeDomains } from "./academic-catalog";

const program = { name: "Diploma", code: "DIP", durationYears: 1, semesters: [{ number: 1 }, { number: 2 }], domains: [{ name: "General", code: "GEN", classes: [{ name: "General 1", code: "G1" }] }], subjects: [{ name: "Foundation", code: "FD1" }], batches: [{ startYear: 2026, activeSemesterNumber: 1 }] };

describe("academic setup", () => {
  it("requires a complete, distinct semester sequence", () => {
    expect(academicCatalogSchema.safeParse({ programs: [program] }).success).toBe(true);
    expect(academicCatalogSchema.safeParse({ programs: [{ ...program, semesters: [{ number: 1 }, { number: 1 }] }] }).success).toBe(false);
  });
  it("rejects duplicate program and class codes", () => {
    expect(academicCatalogSchema.safeParse({ programs: [program, program] }).success).toBe(false);
    expect(academicCatalogSchema.safeParse({ programs: [{ ...program, domains: [{ ...program.domains[0], classes: [program.domains[0].classes[0], program.domains[0].classes[0]] }] }] }).success).toBe(false);
  });
  it("keeps referenced class IDs and omitted historical classes", () => {
    const domainId = new ObjectId(); const classId = new ObjectId(); const historicalId = new ObjectId();
    const merged = mergeDomains([{ _id: domainId, name: "General", normalizedName: "general", code: "GEN", classes: [{ _id: classId, name: "General 1", normalizedName: "general 1", code: "G1" }, { _id: historicalId, name: "General 2", normalizedName: "general 2", code: "G2" }] }], program.domains);
    expect(merged[0]._id).toEqual(domainId);
    expect(merged[0].classes.map((classOption: { _id: ObjectId }) => classOption._id)).toEqual([classId, historicalId]);
  });
});