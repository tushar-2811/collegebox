import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getCurrentUser } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db/mongodb";
import { collections } from "@/lib/db/models";
import { decodeKey, getClassSemesterReport, type ClassKey } from "@/lib/data/teacher-register";
import { parseReportFormat, percentageText, reportFileResponse, safeFilenamePart } from "@/lib/data/report-files";
import { labsHeldText, subjectColumnLabel } from "@/lib/domain/class-reports";
import { withApiGuard } from "@/lib/security/api-guard";

export const runtime = "nodejs";

async function downloadClassSemester(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in to download a class report." }, { status: 401 });
  if ((user.role !== "teacher" && user.role !== "admin") || !user.onboardingComplete) return NextResponse.json({ error: "Only college staff can download a class report." }, { status: 403 });
  const params = new URL(request.url).searchParams;
  const format = parseReportFormat(params.get("format"));
  if (!format) return NextResponse.json({ error: "Downloads are available as Excel (xlsx) only." }, { status: 400 });
  const key = decodeKey(params.get("class"), false) as ClassKey | null;
  if (!key) return NextResponse.json({ error: "Choose a class and semester." }, { status: 400 });
  const report = await getClassSemesterReport(user, key);
  if (!report) return NextResponse.json({ error: "Your staff access is not active." }, { status: 403 });
  if (!report.rows.length) return NextResponse.json({ error: report.subjects.length ? "No students were on the roster of these sessions, so there is nothing to download yet." : "No closed sessions were found for that class and semester." }, { status: 404 });

  // This report includes other teachers' sessions, so every download is audited.
  await collections(await getDatabase()).auditEvents.insertOne({
    institutionId: report.institutionId, actorId: report.actorId, action: "CLASS_REPORT_EXPORTED", resourceType: "class", resourceId: new ObjectId(key.classId),
    after: { programId: new ObjectId(key.programId), batchId: new ObjectId(key.batchId), termId: new ObjectId(key.termId), format, subjects: report.subjects.length }, createdAt: new Date(),
  });

  const subjectHeaders = report.subjects.map(subjectColumnLabel);
  const overallHeaders = ["Overall present", "Overall total", "Attendance %"];
  const overallCells = (row: (typeof report.rows)[number]) => [String(row.overall.present), String(row.overall.total), percentageText(row.percentage)];
  return reportFileResponse({
    filename: `class-semester-${safeFilenamePart(report.label)}`,
    headers: ["Roll number", "Student", ...subjectHeaders, ...overallHeaders],
    rows: report.rows.map((row) => [row.student.rollNumber, row.student.name, ...row.subjects.map((totals) => (totals.total ? `${totals.present}/${totals.total}` : "–")), ...overallCells(row)]),
    metadata: {
      institutionName: report.college.name,
      timezone: report.college.timezone,
      generatedAt: new Date(),
      sourceRows: report.rows.length,
      filters: report.label,
      title: "Semester attendance · all subjects",
      sheetName: "Semester summary",
      details: [
        ...report.subjects.map((subject): [string, string] => [subjectColumnLabel(subject), `${subject.classes} classes${labsHeldText(subject.heldByGroup)} · ${subject.teachers.join(", ")}`]),
        ["Lab totals", "Each student's lab total counts only the labs held for their own lab group."],
      ],
    },
  });
}

export const GET = withApiGuard(downloadClassSemester, { limit: 20 });
