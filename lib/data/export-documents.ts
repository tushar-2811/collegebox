import "regenerator-runtime/runtime.js";
import { PassThrough, Readable } from "node:stream";
import ExcelJS from "exceljs";

export type ReportMetadata = {
  institutionName: string;
  timezone: string;
  generatedAt: Date;
  sourceRows: number;
  filters: string;
  // Optional presentation for purpose-built reports (student semester, class register, class semester).
  title?: string;
  sheetName?: string;
  details?: [string, string][];
};

export function xlsxStream(headers: string[], rows: AsyncIterable<string[]>, metadata: ReportMetadata) {
  const stream = new PassThrough();
  const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({ stream, useStyles: true, useSharedStrings: false });
  workbook.creator = "CollegeBox";
  const sheet = workbook.addWorksheet(metadata.sheetName ?? "Attendance", { views: [{ state: "frozen", ySplit: 1 }] });
  sheet.columns = headers.map((header) => ({ width: /note|Student|Class/.test(header) ? 32 : 22 }));
  const heading = sheet.addRow(headers);
  heading.font = { bold: true };
  heading.commit();
  void (async () => {
    let exported = 0;
    for await (const row of rows) {
      if (stream.destroyed) return;
      sheet.addRow(row).commit();
      exported += 1;
    }
    sheet.commit();
    const details = workbook.addWorksheet("Report details");
    details.columns = [{ width: 24 }, { width: 100 }];
    for (const row of [
      ...(metadata.title ? [["Report", metadata.title]] : []),
      ["College", metadata.institutionName], ["Timezone", metadata.timezone],
      ["Generated at", metadata.generatedAt.toISOString()], ["Filters", metadata.filters],
      ["Matching attendance rows", String(metadata.sourceRows)], ["Exported report rows", String(exported)],
      ["Percentage", "Present ÷ classes held. Check-ins awaiting teacher review count as absent until approved."],
      ...(metadata.details ?? []),
    ]) details.addRow(row).commit();
    details.commit();
    await workbook.commit();
  })().catch((error: unknown) => stream.destroy(error instanceof Error ? error : new Error("Export failed.")));
  return Readable.toWeb(stream) as ReadableStream<Uint8Array>;
}
