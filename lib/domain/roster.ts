import ExcelJS from "exceljs";
import { z } from "zod";

export const rosterStudentSchema = z.object({
  rollNumber: z.string().trim().min(1, "Roll number is required.").max(40),
  enrollmentNumber: z.string().trim().min(2, "Enrollment number is required.").max(40),
  fullName: z.string().trim().min(2, "Full name is required.").max(100),
  email: z.email("Enter a valid email.").transform((email) => email.toLowerCase()),
  labGroup: z.string().trim().max(20).optional().transform((value) => value ? value.toUpperCase() : undefined),
});
export type RosterStudent = z.infer<typeof rosterStudentSchema>;

// Template column order; headers are matched ignoring case, spaces and punctuation, so "Roll No." also works.
export const ROSTER_COLUMNS = [
  { key: "rollNumber", header: "Roll number", aliases: ["rollnumber", "rollno", "roll"], width: 14 },
  { key: "enrollmentNumber", header: "Enrollment number", aliases: ["enrollmentnumber", "enrolmentnumber", "enrollmentno", "enrolmentno", "enrollment", "enrolment"], width: 20 },
  { key: "fullName", header: "Full name", aliases: ["fullname", "name", "studentname"], width: 28 },
  { key: "email", header: "Email", aliases: ["email", "emailaddress", "googleemail"], width: 32 },
  { key: "labGroup", header: "Lab group", aliases: ["labgroup", "group"], width: 11 },
] as const;
const REQUIRED = ROSTER_COLUMNS.filter((column) => column.key !== "labGroup");
export const MAX_ROSTER_BYTES = 200_000;
const MAX_STUDENTS = 100;

type RosterKey = (typeof ROSTER_COLUMNS)[number]["key"];
// Plain text of any cell. Apple Numbers and Excel can store emails as hyperlinks whose text is rich text, and numbers,
// dates or formula results as non-strings, so ExcelJS's cell.text is not always a string.
export function cellText(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if ("richText" in value) return value.richText.map((run) => run.text).join("");
  if ("hyperlink" in value) return cellText((value as { text: ExcelJS.CellValue }).text ?? value.hyperlink);
  if ("result" in value) return cellText((value as { result?: ExcelJS.CellValue }).result ?? null);
  if ("error" in value) return "";
  return "";
}

const normalizeHeader = (value: string) => value.replace(/^﻿/, "").toLowerCase().replace(/[^a-z]/g, "");
const columnFor = (header: string) => ROSTER_COLUMNS.find((column) => (column.aliases as readonly string[]).includes(normalizeHeader(header)))?.key;

export async function parseStudentRoster(file: Buffer | ArrayBuffer) {
  if (file.byteLength > MAX_ROSTER_BYTES) throw new Error("Use an Excel file under 200 KB with at most 100 students.");
  const workbook = new ExcelJS.Workbook();
  try { await workbook.xlsx.load(file as ArrayBuffer); }
  catch { throw new Error("Upload the roster as an Excel (.xlsx) file. Download the template to start."); }
  const sheet = workbook.worksheets[0];
  if (!sheet) throw new Error("The Excel file has no sheet.");
  const columns = new Map<number, RosterKey>();
  sheet.getRow(1).eachCell((cell, columnNumber) => {
    const header = cellText(cell.value).trim();
    if (!header) return;
    const key = columnFor(header);
    if (!key) throw new Error(`Unknown column "${header}". Use the template's columns: ${ROSTER_COLUMNS.map((column) => column.header).join(", ")}.`);
    if ([...columns.values()].includes(key)) throw new Error(`The column "${header}" appears twice.`);
    columns.set(columnNumber, key);
  });
  const missing = REQUIRED.filter((column) => ![...columns.values()].includes(column.key));
  if (missing.length) throw new Error(`Add the ${missing.map((column) => column.header).join(", ")} ${missing.length === 1 ? "column" : "columns"}. Download the template to start.`);

  const students: RosterStudent[] = [];
  const seen = { email: new Set<string>(), roll: new Set<string>(), enrollment: new Set<string>() };
  for (let rowNumber = 2; rowNumber <= sheet.rowCount; rowNumber += 1) {
    const row = sheet.getRow(rowNumber);
    const values: Partial<Record<RosterKey, string>> = {};
    let extra = false;
    row.eachCell((cell, columnNumber) => {
      const text = cellText(cell.value).trim();
      const key = columns.get(columnNumber);
      if (key) values[key] = text;
      else if (text) extra = true;
    });
    // Formatted but empty rows are common in Excel sheets; skip them.
    if (!Object.values(values).some(Boolean)) {
      if (extra) throw new Error(`Row ${rowNumber} has values outside the roster columns.`);
      continue;
    }
    if (extra) throw new Error(`Row ${rowNumber} has values outside the roster columns.`);
    const parsed = rosterStudentSchema.safeParse({ ...values, labGroup: values.labGroup || undefined });
    if (!parsed.success) throw new Error(`Row ${rowNumber}: ${parsed.error.issues[0]?.message ?? "Invalid student details."}`);
    const student = parsed.data;
    if (seen.email.has(student.email)) throw new Error(`Row ${rowNumber} repeats the email ${student.email}.`);
    if (seen.roll.has(student.rollNumber.toLowerCase())) throw new Error(`Row ${rowNumber} repeats the roll number ${student.rollNumber}.`);
    if (seen.enrollment.has(student.enrollmentNumber.toLowerCase())) throw new Error(`Row ${rowNumber} repeats the enrollment number ${student.enrollmentNumber}.`);
    seen.email.add(student.email); seen.roll.add(student.rollNumber.toLowerCase()); seen.enrollment.add(student.enrollmentNumber.toLowerCase());
    students.push(student);
    if (students.length > MAX_STUDENTS) break;
  }
  if (!students.length || students.length > MAX_STUDENTS) throw new Error("Import between one and 100 students at a time.");
  return students;
}

// The downloadable template: text-formatted columns so Excel keeps leading zeros in roll and enrollment numbers.
export async function studentRosterTemplate() {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "CollegeBox";
  const sheet = workbook.addWorksheet("Students", { views: [{ state: "frozen", ySplit: 1 }] });
  sheet.columns = ROSTER_COLUMNS.map((column) => ({ header: column.header, key: column.key, width: column.width, style: { numFmt: "@" } }));
  sheet.getRow(1).font = { bold: true };
  sheet.addRow({ rollNumber: "001", enrollmentNumber: "2024CSE0001", fullName: "Jane Student", email: "jane@example.com", labGroup: "G1" });
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

export type IssuedInvitationRow = { rollNumber: string; enrollmentNumber: string; fullName: string; email: string; inviteUrl: string; expiresAt: string };

// Private invitation links for the admin to share when email is off; returned once, right after the import.
export async function invitationLinksWorkbook(rows: IssuedInvitationRow[]) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "CollegeBox";
  const sheet = workbook.addWorksheet("Invitations", { views: [{ state: "frozen", ySplit: 1 }] });
  sheet.columns = [
    { header: "Roll number", key: "rollNumber", width: 14, style: { numFmt: "@" } },
    { header: "Enrollment number", key: "enrollmentNumber", width: 20, style: { numFmt: "@" } },
    { header: "Full name", key: "fullName", width: 28 },
    { header: "Email", key: "email", width: 32 },
    { header: "Invitation link", key: "inviteUrl", width: 60 },
    { header: "Expires", key: "expiresAt", width: 20, style: { numFmt: "dd mmm yyyy hh:mm" } },
  ];
  sheet.getRow(1).font = { bold: true };
  for (const row of rows) sheet.addRow({ ...row, inviteUrl: { text: row.inviteUrl, hyperlink: row.inviteUrl }, expiresAt: new Date(row.expiresAt) });
  return Buffer.from(await workbook.xlsx.writeBuffer());
}
