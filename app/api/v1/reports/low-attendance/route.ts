import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getCurrentUser } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db/mongodb";
import { collections } from "@/lib/db/models";
import { getLowAttendance } from "@/lib/data/low-attendance";
import { decodeKey, type ClassKey } from "@/lib/data/teacher-register";
import { parseReportFormat, percentageText, reportFileResponse, safeFilenamePart } from "@/lib/data/report-files";
import { withApiGuard } from "@/lib/security/api-guard";

export const runtime = "nodejs";

// Excel shortage list: one row per student and subject below the college minimum, with the classes needed to recover.
async function downloadLowAttendance(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in to download the list." }, { status: 401 });
  if ((user.role !== "teacher" && user.role !== "admin") || !user.onboardingComplete) return NextResponse.json({ error: "Only college staff can download the list." }, { status: 403 });
  const params = new URL(request.url).searchParams;
  const format = parseReportFormat(params.get("format"));
  if (!format) return NextResponse.json({ error: "Downloads are available as Excel (xlsx) only." }, { status: 400 });
  const key = decodeKey(params.get("class"), false) as ClassKey | null;
  if (!key) return NextResponse.json({ error: "Choose a class and semester." }, { status: 400 });
  const list = await getLowAttendance(user, key);
  if (!list) return NextResponse.json({ error: "Your staff access is not active." }, { status: 403 });
  if (!list.rows.length) return NextResponse.json({ error: `No student in this class is below ${list.minimum}%.` }, { status: 404 });

  await collections(await getDatabase()).auditEvents.insertOne({
    institutionId: list.institutionId, actorId: list.actorId, action: "LOW_ATTENDANCE_EXPORTED", resourceType: "class", resourceId: new ObjectId(key.classId),
    after: { programId: new ObjectId(key.programId), batchId: new ObjectId(key.batchId), termId: new ObjectId(key.termId), format, students: list.rows.length, minimumPercent: list.minimum }, createdAt: new Date(),
  });

  const rows = list.rows.flatMap((row) => {
    const overall = [`${row.overall.present}/${row.overall.total}`, percentageText(row.overall.percentage)];
    const subjects = row.subjects.length ? row.subjects : [null];
    return subjects.map((subject) => [row.student.rollNumber, row.student.name, subject ? subject.label : "Overall only", subject ? `${subject.present}/${subject.total}` : "", subject ? percentageText(subject.percentage) : "", subject ? (subject.mustAttend === null ? "Cannot reach" : String(subject.mustAttend)) : "", ...overall]);
  });
  return reportFileResponse({
    filename: `low-attendance-${safeFilenamePart(list.label)}`,
    headers: ["Roll number", "Student", "Subject", "Present/total", "Attendance %", `Classes in a row to reach ${list.minimum}%`, "Overall present/total", "Overall %"],
    rows,
    metadata: {
      institutionName: list.college.name,
      timezone: list.college.timezone,
      generatedAt: new Date(),
      sourceRows: rows.length,
      filters: list.label,
      title: `Students below ${list.minimum}% attendance`,
      sheetName: "Low attendance",
      details: [["Minimum", `${list.minimum}% (college setting)`], ["Students below the minimum", `${list.rows.length} of ${list.students}`], ["Awaiting review", "Counted as absent until a teacher approves."]],
    },
  });
}

export const GET = withApiGuard(downloadLowAttendance, { limit: 20 });
