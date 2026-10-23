import "server-only";

import { NextResponse } from "next/server";
import { reportPdf, xlsxStream, type ReportMetadata } from "@/lib/data/export-documents";
export { percentageText } from "@/lib/domain/reports";

export type ReportFormat = "xlsx" | "pdf";

export function parseReportFormat(value: string | null): ReportFormat | null {
  const format = value ?? "xlsx";
  return format === "xlsx" || format === "pdf" ? format : null;
}

export function safeFilenamePart(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "report";
}

// Builds an Excel or PDF download. Excel always gets the full table; PDF may use a narrower printable table.
export async function reportFileResponse({ format, filename, headers, rows, pdfHeaders, pdfRows, metadata }: {
  format: ReportFormat;
  filename: string;
  headers: string[];
  rows: string[][];
  pdfHeaders?: string[];
  pdfRows?: string[][];
  metadata: ReportMetadata;
}) {
  const base = { "content-disposition": `attachment; filename="${filename}.${format}"`, "cache-control": "private, no-store" };
  if (format === "xlsx") {
    async function* stream() { for (const row of rows) yield row; }
    return new NextResponse(xlsxStream(headers, stream(), metadata), { headers: { ...base, "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" } });
  }
  try {
    const bytes = await reportPdf(pdfHeaders ?? headers, pdfRows ?? rows, metadata);
    return new NextResponse(new Uint8Array(bytes), { headers: { ...base, "content-type": "application/pdf" } });
  } catch (error) {
    if (error instanceof Error && error.message === "PDF_UNSUPPORTED_TEXT") return NextResponse.json({ error: "Some names use characters the PDF fonts cannot show. Download the Excel file instead." }, { status: 422 });
    throw error;
  }
}
