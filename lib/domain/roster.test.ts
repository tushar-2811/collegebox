import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { parseStudentRoster, parseTeacherRoster, studentRosterTemplate, teacherRosterTemplate } from "./roster";

async function workbook(rows: (string | number | null)[][]) {
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet("Students");
  for (const row of rows) sheet.addRow(row);
  return Buffer.from(await book.xlsx.writeBuffer());
}
const header = ["Roll number", "Enrollment number", "Full name", "Email", "Lab group"];

describe("student roster", () => {
  it("parses the template columns and normalizes values", async () => {
    const rows = await parseStudentRoster(await workbook([header, ["0012", "2024cse0012", "Doe, Jane", "JANE@example.com", "g1"]]));
    expect(rows).toEqual([{ rollNumber: "0012", enrollmentNumber: "2024cse0012", fullName: "Doe, Jane", email: "jane@example.com", labGroup: "G1" }]);
  });

  it("accepts columns in another order, loose header names and no lab group", async () => {
    const rows = await parseStudentRoster(await workbook([["Email", "Name", "Roll No.", "Enrolment No"], ["jane@example.com", "Jane Doe", 12, "EN-12"]]));
    expect(rows[0]).toMatchObject({ rollNumber: "12", enrollmentNumber: "EN-12", labGroup: undefined });
  });

  it("reads emails saved as rich-text hyperlinks, as Apple Numbers exports them", async () => {
    const book = new ExcelJS.Workbook();
    const sheet = book.addWorksheet("Students");
    sheet.addRow(header);
    sheet.addRow(["1", "E1", { richText: [{ text: "Jane " }, { font: { bold: true }, text: "Doe" }] }, { text: { richText: [{ text: "jane@example.com" }] }, hyperlink: "mailto:jane@example.com" }]);
    sheet.addRow(["2", "E2", "John Doe", { text: "john@example.com", hyperlink: "mailto:john@example.com" }]);
    const rows = await parseStudentRoster(Buffer.from(await book.xlsx.writeBuffer()));
    expect(rows.map((row) => [row.fullName, row.email])).toEqual([["Jane Doe", "jane@example.com"], ["John Doe", "john@example.com"]]);
  });

  it("parses the downloadable template", async () => expect(await parseStudentRoster(await studentRosterTemplate())).toHaveLength(1));

  it("skips empty rows", async () => expect(await parseStudentRoster(await workbook([header, [null], ["1", "E1", "Jane Doe", "jane@example.com"], [], ["2", "E2", "John Doe", "john@example.com"]]))).toHaveLength(2));

  it("rejects missing or unknown columns, bad rows and duplicates", async () => {
    await expect(parseStudentRoster(await workbook([["Roll number", "Full name", "Email"], ["1", "Jane", "jane@example.com"]]))).rejects.toThrow("Enrollment number column");
    await expect(parseStudentRoster(await workbook([[...header, "Phone"], ["1", "E1", "Jane", "jane@example.com", "", "99"]]))).rejects.toThrow('Unknown column "Phone"');
    await expect(parseStudentRoster(await workbook([header, ["1", "", "Jane Doe", "jane@example.com"]]))).rejects.toThrow("Row 2: Enrollment number is required.");
    await expect(parseStudentRoster(await workbook([header, ["1", "E1", "Jane Doe", "jane@example.com", "G1", "extra"]]))).rejects.toThrow("outside the roster columns");
    await expect(parseStudentRoster(await workbook([header, ["1", "E1", "Jane Doe", "jane@example.com"], ["2", "e1", "John Doe", "john@example.com"]]))).rejects.toThrow("repeats the enrollment number");
    await expect(parseStudentRoster(await workbook([header, ["1", "E1", "Jane Doe", "jane@example.com"], ["2", "E2", "John Doe", "JANE@example.com"]]))).rejects.toThrow("repeats the email");
  });

  it("rejects CSV and other non-Excel files", async () => await expect(parseStudentRoster(Buffer.from("fullName,email,rollNumber\nJane,jane@example.com,1"))).rejects.toThrow(".xlsx"));

  it("rejects oversized batches", async () => await expect(parseStudentRoster(await workbook([header, ...Array.from({ length: 101 }, (_, index) => [`R${index}`, `E${index}`, `Student ${index}`, `student${index}@example.com`])]))).rejects.toThrow("100 students"));
});

describe("teacher roster", () => {
  const teacherHeader = ["Full name", "Employee ID", "Phone number", "Email", "Designation"];

  it("parses the template and loose headers, keeping identifiers as text", async () => {
    expect(await parseTeacherRoster(await teacherRosterTemplate())).toEqual([{ fullName: "Asha Verma", employeeId: "EMP0001", phoneNumber: "+91 98765 43210", email: "asha.verma@example.com", designation: "Assistant Professor" }]);
    const rows = await parseTeacherRoster(await workbook([["Name", "Emp ID", "Mobile", "Email", "Designation"], ["Ravi Kumar", 1042, 9876543210, "RAVI@Example.com", "Professor"]]));
    expect(rows[0]).toMatchObject({ employeeId: "1042", phoneNumber: "9876543210", email: "ravi@example.com" });
  });

  it("requires every column and rejects bad phones and repeated employee IDs", async () => {
    await expect(parseTeacherRoster(await workbook([["Full name", "Employee ID", "Email", "Designation"], ["Ravi", "E1", "ravi@example.com", "Professor"]]))).rejects.toThrow("Phone number column");
    await expect(parseTeacherRoster(await workbook([teacherHeader, ["Ravi Kumar", "E1", "", "ravi@example.com", "Professor"]]))).rejects.toThrow("Row 2: Phone number is required.");
    await expect(parseTeacherRoster(await workbook([teacherHeader, ["Ravi Kumar", "E1", "call me", "ravi@example.com", "Professor"]]))).rejects.toThrow("Row 2: Enter a valid phone number.");
    await expect(parseTeacherRoster(await workbook([teacherHeader, ["Ravi Kumar", "E1", "9876543210", "ravi@example.com", "Professor"], ["Meera Shah", "e1", "9876543211", "meera@example.com", "Professor"]]))).rejects.toThrow("repeats the employee ID");
    await expect(parseTeacherRoster(await workbook([teacherHeader]))).rejects.toThrow("100 teachers");
  });
});
