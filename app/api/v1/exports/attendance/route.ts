import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { attendanceExportHeaders, attendanceSummaryHeaders, getAttendanceExportCount, getAttendanceExportRows, getAttendanceSummaryRows, getReportContext, iterateAttendanceExportRows } from "@/lib/data/exports";
import { parseAttendanceExportFilters } from "@/lib/domain/report-filters";
import { csvStream, reportPdf, xlsxStream } from "@/lib/data/export-documents";
import { withApiGuard } from "@/lib/security/api-guard";

export const runtime = "nodejs";
export const maxDuration = 60;

async function downloadAttendance(request: Request) {
  const user = await getCurrentUser();
  if (!user || !user.onboardingComplete) return NextResponse.json({ error: "Sign in to export attendance." }, { status: 401 });
  const searchParams = new URL(request.url).searchParams;
  const format = searchParams.get("format") ?? "csv";
  if (!(["csv", "xlsx", "pdf"] as string[]).includes(format)) return NextResponse.json({ error: "Supported formats are csv, xlsx, and pdf." }, { status: 400 });
  const parsedFilters = parseAttendanceExportFilters(searchParams);
  if (!parsedFilters.success) return NextResponse.json({ error: parsedFilters.error.issues[0]?.message ?? "Invalid report filters." }, { status: 400 });
  const view = searchParams.get("view") ?? (format === "pdf" && !parsedFilters.data.status ? "summary" : "detail");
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

  if (format === "csv") {
    return new NextResponse(csvStream(headers, rows), { headers: { ...downloadHeaders, "content-type": "text/csv; charset=utf-8" } });
  }
  if (format === "xlsx") {
    return new NextResponse(xlsxStream(headers, rows, metadata), { headers: { ...downloadHeaders, "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" } });
  }

  if ((summary?.length ?? sourceRows) > 5000) return NextResponse.json({ error: "This PDF is too large. Use CSV or Excel, or narrow the report filters." }, { status: 413 });
  try {
    const bytes = await reportPdf(headers, summary ?? await getAttendanceExportRows(user, parsedFilters.data), metadata);
    return new NextResponse(new Uint8Array(bytes), { headers: { ...downloadHeaders, "content-type": "application/pdf" } });
  } catch (error) {
    if (error instanceof Error && error.message === "PDF_UNSUPPORTED_TEXT") return NextResponse.json({ error: "Some text is not supported by the bundled PDF fonts. CSV and Excel preserve all names." }, { status: 422 });
    throw error;
  }
}

export const GET = withApiGuard(downloadAttendance, { limit: 10 });
