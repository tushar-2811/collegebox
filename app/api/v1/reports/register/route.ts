import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { decodeKey, getTeacherRegister, type RegisterKey } from "@/lib/data/teacher-register";
import { parseReportFormat, percentageText, reportFileResponse, safeFilenamePart } from "@/lib/data/report-files";
import { registerLegend } from "@/lib/domain/class-reports";
import { withApiGuard } from "@/lib/security/api-guard";

export const runtime = "nodejs";

const rangeSchema = z.object({ from: z.iso.date().optional(), to: z.iso.date().optional() }).refine((range) => !range.from || !range.to || range.from <= range.to, "The start date must be before the end date.");

async function downloadRegister(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in to download a register." }, { status: 401 });
  if (user.role !== "teacher" || !user.onboardingComplete) return NextResponse.json({ error: "Only teachers can download a class register." }, { status: 403 });
  const params = new URL(request.url).searchParams;
  const format = parseReportFormat(params.get("format"));
  if (!format) return NextResponse.json({ error: "Downloads are available as Excel (xlsx) or PDF." }, { status: 400 });
  const key = decodeKey(params.get("class"), true) as RegisterKey | null;
  const range = rangeSchema.safeParse({ from: params.get("from") || undefined, to: params.get("to") || undefined });
  if (!key || !range.success) return NextResponse.json({ error: "Choose a class, subject, and valid dates." }, { status: 400 });
  const register = await getTeacherRegister(user, key, range.data);
  if (!register) return NextResponse.json({ error: "Your teacher access is not active." }, { status: 403 });
  const dateLabel = (date: Date) => date.toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "numeric", minute: "2-digit", timeZone: register.college.timezone });
  const totalsHeaders = ["Present", "Total classes", "Attendance %"];
  const totalsCells = (row: (typeof register.rows)[number]) => [String(row.totals.present), String(row.totals.total), percentageText(row.percentage)];
  return reportFileResponse({
    format,
    filename: `register-${safeFilenamePart(register.label)}-${safeFilenamePart(register.subject)}`,
    headers: ["Roll number", "Student", ...register.sessions.map((session) => dateLabel(session.openedAt)), ...totalsHeaders],
    rows: register.rows.map((row) => [row.student.rollNumber, row.student.name, ...row.cells, ...totalsCells(row)]),
    // The date grid does not fit a printed page once a semester has many classes; the PDF is the printable summary.
    pdfHeaders: ["Roll number", "Student", ...totalsHeaders],
    pdfRows: register.rows.map((row) => [row.student.rollNumber, row.student.name, ...totalsCells(row)]),
    metadata: {
      institutionName: register.college.name,
      timezone: register.college.timezone,
      generatedAt: new Date(),
      sourceRows: register.sessions.length,
      filters: `${register.label} · ${register.subject}${range.data.from || range.data.to ? ` · ${range.data.from ?? "start"} to ${range.data.to ?? "today"}` : ""}`,
      title: `Attendance register · ${register.subject}`,
      sheetName: "Register",
      details: [["Teacher", register.teacher], ["Classes held", String(register.sessions.length)], ["Legend", registerLegend]],
    },
  });
}

export const GET = withApiGuard(downloadRegister, { limit: 20 });
