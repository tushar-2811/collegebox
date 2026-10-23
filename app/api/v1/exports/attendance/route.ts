import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { attendanceExportHeaders, attendanceSummaryHeaders, getAttendanceExportCount, getAttendanceSummaryRows, getReportContext, iterateAttendanceExportRows } from "@/lib/data/exports";
import { parseAttendanceExportFilters } from "@/lib/domain/report-filters";
import { xlsxStream } from "@/lib/data/export-documents";
import { withApiGuard } from "@/lib/security/api-guard";

export const runtime = "nodejs";
export const maxDuration = 60;

async function downloadAttendance(request: Request) {
  const user = await getCurrentUser();
  if (!user || !user.onboardingComplete) return NextResponse.json({ error: "Sign in to export attendance." }, { status: 401 });
  const searchParams = new URL(request.url).searchParams;
  const format = searchParams.get("format") ?? "xlsx";
  if (format !== "xlsx") return NextResponse.json({ error: "Downloads are available as Excel (xlsx) only." }, { status: 400 });
  const parsedFilters = parseAttendanceExportFilters(searchParams);
  if (!parsedFilters.success) return NextResponse.json({ error: parsedFilters.error.issues[0]?.message ?? "Invalid report filters." }, { status: 400 });
  const view = searchParams.get("view") ?? "detail";
  if (view !== "detail" && view !== "summary") return NextResponse.json({ error: "Choose a detail or summary report." }, { status: 400 });
  if (view === "summary" && parsedFilters.data.status) return NextResponse.json({ error: "Summary percentages require all attendance statuses." }, { status: 400 });
  const [context, sourceRows] = await Promise.all([getReportContext(user), getAttendanceExportCount(user, parsedFilters.data)]);
  const metadata = { ...context, sourceRows, filters: new URLSearchParams(Object.entries(parsedFilters.data).filter((entry): entry is [string, string] => typeof entry[1] === "string")).toString() || "All authorized records" };
  const headers = view === "summary" ? attendanceSummaryHeaders : attendanceExportHeaders.map((header) => /date| at/.test(header) ? `${header} (${context.timezone})` : header);
  const summary = view === "summary" ? await getAttendanceSummaryRows(user, parsedFilters.data) : null;
  async function* summaryRows() { for (const row of summary ?? []) yield row; }
  const rows = summary ? summaryRows() : iterateAttendanceExportRows(user, parsedFilters.data);
  const date = new Date().toISOString().slice(0, 10);
  const filename = `collegebox-attendance-${view}-${date}.${format}`;
  const downloadHeaders = { "content-disposition": `attachment; filename="${filename}"`, "cache-control": "private, no-store", "x-report-source-rows": String(sourceRows), "x-report-timezone": context.timezone, "x-report-generated-at": context.generatedAt.toISOString() };

  return new NextResponse(xlsxStream(headers, rows, metadata), { headers: { ...downloadHeaders, "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" } });
}

export const GET = withApiGuard(downloadAttendance, { limit: 10 });
