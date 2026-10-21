import { Readable } from "node:stream";
import ExcelJS from "exceljs";
import { z } from "zod";

export const rosterStudentSchema = z.object({ fullName: z.string().trim().min(2).max(100), email: z.email().transform((email) => email.toLowerCase()), rollNumber: z.string().trim().min(2).max(40) });
export type RosterStudent = z.infer<typeof rosterStudentSchema>;

export async function parseStudentRoster(csvText: string) {
  const workbook = new ExcelJS.Workbook();
  const sheet = await workbook.csv.read(Readable.from([csvText]), { map: (value: string) => value });
  const headers = [1, 2, 3].map((column) => String(sheet.getRow(1).getCell(column).value ?? "").replace(/^\uFEFF/, "").trim());
  if (new Set(headers).size !== 3 || !["fullName", "email", "rollNumber"].every((header) => headers.includes(header)) || sheet.getRow(1).cellCount > 3) throw new Error("CSV columns must be fullName, email, rollNumber.");
  const students: RosterStudent[] = [];
  const emails = new Set<string>();
  const rolls = new Set<string>();
  sheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;
    if (row.cellCount > 3) throw new Error(`Row ${rowNumber} contains unexpected columns.`);
    const values = Object.fromEntries(headers.map((header, index) => [header, String(row.getCell(index + 1).value ?? "").trim()]));
    const parsed = rosterStudentSchema.safeParse(values);
    if (!parsed.success) throw new Error(`Row ${rowNumber}: ${parsed.error.issues[0]?.message ?? "Invalid student details."}`);
    const roll = parsed.data.rollNumber.toLowerCase();
    if (emails.has(parsed.data.email) || rolls.has(roll)) throw new Error(`Row ${rowNumber} duplicates an email or roll number.`);
    emails.add(parsed.data.email); rolls.add(roll); students.push(parsed.data);
  });
  if (!students.length || students.length > 100) throw new Error("Import between one and 100 students at a time.");
  return students;
}