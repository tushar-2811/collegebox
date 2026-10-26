import ExcelJS from "exceljs";
import { z } from "zod";

// Excel rosters the administrator uploads to invite people in bulk: students (with their class placement) and
// teachers (with their staff details). Both share the parser, the template and the invitation-links workbook.

export const MAX_ROSTER_BYTES = 200_000;
const MAX_ROWS = 100;

type RosterColumn<Key extends string> = { key: Key; header: string; aliases: readonly string[]; width: number; optional?: boolean; text?: boolean };

const email = z.email("Enter a valid email.").transform((value) => value.toLowerCase());

export const rosterStudentSchema = z.object({
  rollNumber: z.string().trim().min(1, "Roll number is required.").max(40),
  enrollmentNumber: z.string().trim().min(2, "Enrollment number is required.").max(40),
  fullName: z.string().trim().min(2, "Full name is required.").max(100),
  email,
  labGroup: z.string().trim().max(20).optional().transform((value) => value ? value.toUpperCase() : undefined),
});
export type RosterStudent = z.infer<typeof rosterStudentSchema>;

export const PHONE_PATTERN = /^\+?[0-9][0-9\s-]{7,22}$/;
export const rosterTeacherSchema = z.object({
  fullName: z.string().trim().min(2, "Full name is required.").max(100),
  employeeId: z.string().trim().min(1, "Employee ID is required.").max(40),
  phoneNumber: z.string().trim().min(1, "Phone number is required.").max(24).regex(PHONE_PATTERN, "Enter a valid phone number."),
  email,
  designation: z.string().trim().min(2, "Designation is required.").max(80),
});
export type RosterTeacher = z.infer<typeof rosterTeacherSchema>;

// Template column order; headers are matched ignoring case, spaces and punctuation, so "Roll No." also works.
export const STUDENT_COLUMNS = [
  { key: "rollNumber", header: "Roll number", aliases: ["rollnumber", "rollno", "roll"], width: 14, text: true },
  { key: "enrollmentNumber", header: "Enrollment number", aliases: ["enrollmentnumber", "enrolmentnumber", "enrollmentno", "enrolmentno", "enrollment", "enrolment"], width: 20, text: true },
  { key: "fullName", header: "Full name", aliases: ["fullname", "name", "studentname"], width: 28 },
  { key: "email", header: "Email", aliases: ["email", "emailaddress", "googleemail"], width: 32 },
  { key: "labGroup", header: "Lab group", aliases: ["labgroup", "group"], width: 11, optional: true },
] as const satisfies readonly RosterColumn<keyof RosterStudent>[];

export const TEACHER_COLUMNS = [
  { key: "fullName", header: "Full name", aliases: ["fullname", "name", "teachername", "staffname"], width: 28 },
  { key: "employeeId", header: "Employee ID", aliases: ["employeeid", "employeeno", "employeenumber", "empid", "empno", "employeecode", "staffid"], width: 16, text: true },
  { key: "phoneNumber", header: "Phone number", aliases: ["phonenumber", "phone", "phoneno", "mobile", "mobilenumber", "mobileno", "contactnumber"], width: 18, text: true },
  { key: "email", header: "Email", aliases: ["email", "emailaddress", "googleemail"], width: 32 },
  { key: "designation", header: "Designation", aliases: ["designation", "title", "position"], width: 24 },
] as const satisfies readonly RosterColumn<keyof RosterTeacher>[];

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
  return "";
}

const normalizeHeader = (value: string) => value.replace(/^﻿/, "").toLowerCase().replace(/[^a-z]/g, "");

async function parseRoster<Key extends string, Row>(file: Buffer | ArrayBuffer, spec: { columns: readonly RosterColumn<Key>[]; schema: z.ZodType<Row>; unique: { key: keyof Row & string; label: string }[]; noun: string }) {
  if (file.byteLength > MAX_ROSTER_BYTES) throw new Error(`Use an Excel file under 200 KB with at most ${MAX_ROWS} ${spec.noun}.`);
  const workbook = new ExcelJS.Workbook();
  try { await workbook.xlsx.load(file as ArrayBuffer); }
  catch { throw new Error("Upload the roster as an Excel (.xlsx) file. Download the template to start."); }
  const sheet = workbook.worksheets[0];
  if (!sheet) throw new Error("The Excel file has no sheet.");
  const columns = new Map<number, Key>();
  sheet.getRow(1).eachCell((cell, columnNumber) => {
    const header = cellText(cell.value).trim();
    if (!header) return;
    const key = spec.columns.find((column) => column.aliases.includes(normalizeHeader(header)))?.key;
    if (!key) throw new Error(`Unknown column "${header}". Use the template's columns: ${spec.columns.map((column) => column.header).join(", ")}.`);
    if ([...columns.values()].includes(key)) throw new Error(`The column "${header}" appears twice.`);
    columns.set(columnNumber, key);
  });
  const missing = spec.columns.filter((column) => !column.optional && ![...columns.values()].includes(column.key));
  if (missing.length) throw new Error(`Add the ${missing.map((column) => column.header).join(", ")} ${missing.length === 1 ? "column" : "columns"}. Download the template to start.`);

  const rows: Row[] = [];
  const seen = new Map(spec.unique.map((unique) => [unique.key, new Set<string>()]));
  for (let rowNumber = 2; rowNumber <= sheet.rowCount; rowNumber += 1) {
    const values: Partial<Record<Key, string>> = {};
    let extra = false;
    sheet.getRow(rowNumber).eachCell((cell, columnNumber) => {
      const text = cellText(cell.value).trim();
      const key = columns.get(columnNumber);
      if (key) values[key] = text;
      else if (text) extra = true;
    });
    if (extra) throw new Error(`Row ${rowNumber} has values outside the roster columns.`);
    // Formatted but empty rows are common in Excel sheets; skip them.
    if (!Object.values(values).some(Boolean)) continue;
    const parsed = spec.schema.safeParse(Object.fromEntries(spec.columns.map((column) => [column.key, values[column.key] || (column.optional ? undefined : "")])));
    if (!parsed.success) throw new Error(`Row ${rowNumber}: ${parsed.error.issues[0]?.message ?? "Invalid details."}`);
    for (const unique of spec.unique) {
      const value = String(parsed.data[unique.key]).toLowerCase();
      if (seen.get(unique.key)!.has(value)) throw new Error(`Row ${rowNumber} repeats the ${unique.label} ${String(parsed.data[unique.key])}.`);
      seen.get(unique.key)!.add(value);
    }
    rows.push(parsed.data);
    if (rows.length > MAX_ROWS) break;
  }
  if (!rows.length || rows.length > MAX_ROWS) throw new Error(`Import between one and ${MAX_ROWS} ${spec.noun} at a time.`);
  return rows;
}

export function parseStudentRoster(file: Buffer | ArrayBuffer) {
  return parseRoster(file, { columns: STUDENT_COLUMNS, schema: rosterStudentSchema, noun: "students", unique: [{ key: "email", label: "email" }, { key: "rollNumber", label: "roll number" }, { key: "enrollmentNumber", label: "enrollment number" }] });
}

export function parseTeacherRoster(file: Buffer | ArrayBuffer) {
  return parseRoster(file, { columns: TEACHER_COLUMNS, schema: rosterTeacherSchema, noun: "teachers", unique: [{ key: "email", label: "email" }, { key: "employeeId", label: "employee ID" }] });
}

// The downloadable template: identifier columns are text-formatted so Excel keeps leading zeros and a leading +.
async function rosterTemplate<Key extends string>(sheetName: string, columns: readonly RosterColumn<Key>[], example: Record<Key, string>) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "CollegeBox";
  const sheet = workbook.addWorksheet(sheetName, { views: [{ state: "frozen", ySplit: 1 }] });
  sheet.columns = columns.map((column) => ({ header: column.header, key: column.key, width: column.width, style: { numFmt: "@" } }));
  sheet.getRow(1).font = { bold: true };
  sheet.addRow(example);
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

export function studentRosterTemplate() {
  return rosterTemplate("Students", STUDENT_COLUMNS, { rollNumber: "001", enrollmentNumber: "2024CSE0001", fullName: "Jane Student", email: "jane@example.com", labGroup: "G1" });
}

export function teacherRosterTemplate() {
  return rosterTemplate("Teachers", TEACHER_COLUMNS, { fullName: "Asha Verma", employeeId: "EMP0001", phoneNumber: "+91 98765 43210", email: "asha.verma@example.com", designation: "Assistant Professor" });
}

type LinkColumn = { header: string; key: string; width: number; text?: boolean };
type IssuedLink = { email: string; inviteUrl: string; expiresAt: string };
export type IssuedInvitationRow = IssuedLink & { rollNumber: string; enrollmentNumber: string; fullName: string };
export type IssuedTeacherInvitationRow = IssuedLink & { fullName: string; employeeId: string; designation: string; phoneNumber: string };

// Private invitation links for the admin to share when email is off; returned once, right after the import.
async function invitationLinksWorkbook(columns: LinkColumn[], rows: (IssuedLink & Record<string, string>)[]) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "CollegeBox";
  const sheet = workbook.addWorksheet("Invitations", { views: [{ state: "frozen", ySplit: 1 }] });
  sheet.columns = [
    ...columns.map((column) => ({ header: column.header, key: column.key, width: column.width, ...(column.text ? { style: { numFmt: "@" } } : {}) })),
    { header: "Invitation link", key: "inviteUrl", width: 60 },
    { header: "Expires", key: "expiresAt", width: 20, style: { numFmt: "dd mmm yyyy hh:mm" } },
  ];
  sheet.getRow(1).font = { bold: true };
  for (const row of rows) sheet.addRow({ ...row, inviteUrl: { text: row.inviteUrl, hyperlink: row.inviteUrl }, expiresAt: new Date(row.expiresAt) });
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

export function studentInvitationLinksWorkbook(rows: IssuedInvitationRow[]) {
  return invitationLinksWorkbook([
    { header: "Roll number", key: "rollNumber", width: 14, text: true },
    { header: "Enrollment number", key: "enrollmentNumber", width: 20, text: true },
    { header: "Full name", key: "fullName", width: 28 },
    { header: "Email", key: "email", width: 32 },
  ], rows);
}

export function teacherInvitationLinksWorkbook(rows: IssuedTeacherInvitationRow[]) {
  return invitationLinksWorkbook([
    { header: "Full name", key: "fullName", width: 28 },
    { header: "Employee ID", key: "employeeId", width: 16, text: true },
    { header: "Designation", key: "designation", width: 24 },
    { header: "Phone number", key: "phoneNumber", width: 18, text: true },
    { header: "Email", key: "email", width: 32 },
  ], rows);
}

export type RenewedInvitationRow = IssuedLink & { role: string };
// New links from a bulk resend made without email.
export function renewedInvitationLinksWorkbook(rows: RenewedInvitationRow[]) {
  return invitationLinksWorkbook([
    { header: "Email", key: "email", width: 32 },
    { header: "Role", key: "role", width: 16 },
  ], rows);
}
