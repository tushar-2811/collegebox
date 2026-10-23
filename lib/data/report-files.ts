import "server-only";

import { NextResponse } from "next/server";
import { xlsxStream, type ReportMetadata } from "@/lib/data/export-documents";
export { percentageText } from "@/lib/domain/reports";

export type ReportFormat = "xlsx";

// Reports are shared as Excel only. A missing format means Excel; anything else is rejected.
export function parseReportFormat(value: string | null): ReportFormat | null {
  return (value ?? "xlsx") === "xlsx" ? "xlsx" : null;
}

export function safeFilenamePart(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "report";
}

export function reportFileResponse({ filename, headers, rows, metadata }: { filename: string; headers: string[]; rows: string[][]; metadata: ReportMetadata }) {
  async function* stream() { for (const row of rows) yield row; }
  return new NextResponse(xlsxStream(headers, stream(), metadata), {
    headers: { "content-disposition": `attachment; filename="${filename}.xlsx"`, "cache-control": "private, no-store", "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
  });
}
