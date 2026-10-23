import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getCurrentUser } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db/mongodb";
import { collections } from "@/lib/db/models";
import { decodeKey, getClassSemesterReport, type ClassKey } from "@/lib/data/teacher-register";
import { parseReportFormat, percentageText, reportFileResponse, safeFilenamePart } from "@/lib/data/report-files";
import { withApiGuard } from "@/lib/security/api-guard";

export const runtime = "nodejs";

// Above this many subjects the per-subject grid no longer fits a printed page; the PDF then shows overall totals.
const PDF_SUBJECT_LIMIT = 8;

async function downloadClassSemester(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in to download a class report." }, { status: 401 });
  if ((user.role !== "teacher" && user.role !== "admin") || !user.onboardingComplete) return NextResponse.json({ error: "Only college staff can download a class report." }, { status: 403 });
  const params = new URL(request.url).searchParams;
  const format = parseReportFormat(params.get("format"));
  if (!format) return NextResponse.json({ error: "Downloads are available as Excel (xlsx) or PDF." }, { status: 400 });
  const key = decodeKey(params.get("class"), false) as ClassKey | null;
  if (!key) return NextResponse.json({ error: "Choose a class and semester." }, { status: 400 });
  const report = await getClassSemesterReport(user, key);
  if (!report) return NextResponse.json({ error: "Your staff access is not active." }, { status: 403 });
  if (!report.rows.length) return NextResponse.json({ error: "No closed sessions were found for that class and semester." }, { status: 404 });

  // This report includes other teachers' sessions, so every download is audited.
  await collections(await getDatabase()).auditEvents.insertOne({
    institutionId: report.institutionId, actorId: report.actorId, action: "CLASS_REPORT_EXPORTED", resourceType: "class", resourceId: new ObjectId(key.classId),
    after: { programId: new ObjectId(key.programId), batchId: new ObjectId(key.batchId), termId: new ObjectId(key.termId), format, subjects: report.subjects.length }, createdAt: new Date(),
  });

  const subjectHeaders = report.subjects.map((subject) => (subject.code ? `${subject.name} (${subject.code})` : subject.name));
  const overallHeaders = ["Overall present", "Overall total", "Attendance %"];
  const overallCells = (row: (typeof report.rows)[number]) => [String(row.overall.present), String(row.overall.total), percentageText(row.percentage)];
  const compactPdf = report.subjects.length > PDF_SUBJECT_LIMIT;
  return reportFileResponse({
    format,
    filename: `class-semester-${safeFilenamePart(report.label)}`,
    headers: ["Roll number", "Student", ...subjectHeaders, ...overallHeaders],
    rows: report.rows.map((row) => [row.student.rollNumber, row.student.name, ...row.subjects.map((totals) => (totals.total ? `${totals.present}/${totals.total}` : "–")), ...overallCells(row)]),
    pdfHeaders: compactPdf ? ["Roll number", "Student", ...overallHeaders] : undefined,
    pdfRows: compactPdf ? report.rows.map((row) => [row.student.rollNumber, row.student.name, ...overallCells(row)]) : undefined,
    metadata: {
      institutionName: report.college.name,
      timezone: report.college.timezone,
      generatedAt: new Date(),
      sourceRows: report.rows.length,
      filters: report.label,
      title: "Semester attendance · all subjects",
      sheetName: "Semester summary",
      details: [
        ...report.subjects.map((subject): [string, string] => [subject.code ? `${subject.name} (${subject.code})` : subject.name, `${subject.classes} classes · ${subject.teachers.join(", ")}`]),
        ...(compactPdf && format === "pdf" ? [["Note", "Per-subject columns are in the Excel download."] as [string, string]] : []),
      ],
    },
  });
}

export const GET = withApiGuard(downloadClassSemester, { limit: 20 });
