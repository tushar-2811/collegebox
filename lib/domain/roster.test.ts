import { describe, expect, it } from "vitest";
import { parseStudentRoster } from "./roster";

describe("verified roster import", () => {
  it("preserves leading zeroes, quoted commas, and normalized emails", async () => {
    const rows = await parseStudentRoster('fullName,email,rollNumber\n"Doe, Jane",JANE@example.com,0012');
    expect(rows).toEqual([{ fullName: "Doe, Jane", email: "jane@example.com", rollNumber: "0012" }]);
  });
  it("accepts the required columns in a different order", async () => expect(await parseStudentRoster("email,rollNumber,fullName\njane@example.com,0012,Jane Doe")).toHaveLength(1));
  it("rejects missing headers, extra fields, and duplicate identities", async () => {
    await expect(parseStudentRoster("name,email,rollNumber\nJane,jane@example.com,0012")).rejects.toThrow("CSV columns");
    await expect(parseStudentRoster("fullName,email,rollNumber\nJane,jane@example.com,0012,admin")).rejects.toThrow("unexpected columns");
    await expect(parseStudentRoster("fullName,email,rollNumber\nJane,jane@example.com,0012\nJohn,JANE@example.com,0013")).rejects.toThrow("duplicates");
  });
  it("rejects oversized batches", async () => await expect(parseStudentRoster("fullName,email,rollNumber\n" + Array.from({ length: 101 }, (_, index) => `Student ${index},student${index}@example.com,R${index}`).join("\n"))).rejects.toThrow("100 students"));
});