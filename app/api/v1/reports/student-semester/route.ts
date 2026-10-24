import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getStudentSemesterReport } from "@/lib/data/student-report";
import { parseReportFormat, percentageText, reportFileResponse, safeFilenamePart } from "@/lib/data/report-files";
import { sessionTypeLabel } from "@/lib/domain/lab-groups";
import { withApiGuard } from "@/lib/security/api-guard";

export const runtime = "nodejs";

async function downloadStudentSemester(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in to download your attendance." }, { status: 401 });
  if (user.role !== "student" || !user.onboardingComplete) return NextResponse.json({ error: "Only students can download a semester report." }, { status: 403 });
  const params = new URL(request.url).searchParams;
  const format = parseReportFormat(params.get("format"));
  if (!format) return NextResponse.json({ error: "Downloads are available as Excel (xlsx) only." }, { status: 400 });
  // Always the signed-in student's own records; a semester they were never enrolled in is not found.
  const report = await getStudentSemesterReport(user, params.get("termId"));
  if (!report) return NextResponse.json({ error: "That semester is not part of your enrollment." }, { status: 404 });
  const headers = ["Subject", "Code", "Type", "Present", "Total classes", "Attendance %"];
  const rows = [
    ...report.subjects.map((subject) => [subject.subject, subject.code, sessionTypeLabel(subject.sessionType), String(subject.present), String(subject.total), percentageText(subject.percentage)]),
    ["Overall", "", "", String(report.overall.present), String(report.overall.total), percentageText(report.overall.percentage)],
  ];
  return reportFileResponse({
    filename: `attendance-${safeFilenamePart(report.student.rollNumber)}-${safeFilenamePart(report.semester.name)}`,
    headers,
    rows,
    metadata: {
      institutionName: report.college.name,
      timezone: report.college.timezone,
      generatedAt: new Date(),
      sourceRows: report.overall.total,
      filters: `${report.student.name} (${report.student.rollNumber}) · ${[report.student.program, report.student.batch, report.student.className].filter(Boolean).join(" · ")} · ${report.semester.name}`,
      title: `Semester attendance · ${report.semester.name}`,
      sheetName: "Semester attendance",
      details: [
        ["Student", `${report.student.name} (${report.student.rollNumber})`],
        ["Semester", report.semester.name],
        ["Awaiting teacher review", `${report.overall.pendingReview} class(es), counted as absent until approved`],
      ],
    },
  });
}

export const GET = withApiGuard(downloadStudentSemester, { limit: 20 });
