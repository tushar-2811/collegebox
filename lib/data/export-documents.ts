import "regenerator-runtime/runtime.js";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { PassThrough, Readable } from "node:stream";
import ExcelJS from "exceljs";
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, rgb, type PDFFont } from "pdf-lib";
import { csvCell } from "@/lib/domain/reports";

export type ReportMetadata = { institutionName: string; timezone: string; generatedAt: Date; sourceRows: number; filters: string };

export function csvStream(headers: string[], rows: AsyncIterable<string[]>) {
  const iterator = rows[Symbol.asyncIterator]();
  const encoder = new TextEncoder();
  let headerPending = true;
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        if (headerPending) { headerPending = false; controller.enqueue(encoder.encode(`\uFEFF${headers.map(csvCell).join(",")}\r\n`)); return; }
        const next = await iterator.next();
        if (next.done) { controller.close(); return; }
        controller.enqueue(encoder.encode(`${next.value.map(csvCell).join(",")}\r\n`));
      } catch (error) { controller.error(error); await iterator.return?.(); }
    },
    async cancel() { await iterator.return?.(); },
  });
}

export function xlsxStream(headers: string[], rows: AsyncIterable<string[]>, metadata: ReportMetadata) {
  const stream = new PassThrough();
  const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({ stream, useStyles: true, useSharedStrings: false });
  workbook.creator = "CollegeBox";
  const sheet = workbook.addWorksheet("Attendance", { views: [{ state: "frozen", ySplit: 1 }] });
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
      ["College", metadata.institutionName], ["Timezone", metadata.timezone],
      ["Generated at", metadata.generatedAt.toISOString()], ["Filters", metadata.filters],
      ["Matching attendance rows", String(metadata.sourceRows)], ["Exported report rows", String(exported)],
      ["Percentage denominator", "Verified/manual present + absent; unresolved records excluded"],
    ]) details.addRow(row).commit();
    details.commit();
    await workbook.commit();
  })().catch((error: unknown) => stream.destroy(error instanceof Error ? error : new Error("Export failed.")));
  return Readable.toWeb(stream) as ReadableStream<Uint8Array>;
}

let fontAssets: Promise<Buffer[]> | undefined;

export async function reportPdf(headers: string[], rows: string[][], metadata: ReportMetadata) {
  const document = await PDFDocument.create();
  document.registerFontkit(fontkit);
  fontAssets ??= Promise.all(["NotoSans.ttf", "NotoSansDevanagari.ttf", "NotoSansSC.ttf"].map((name) => readFile(join(process.cwd(), "public/fonts", name))));
  const fonts = await Promise.all((await fontAssets).map((bytes) => document.embedFont(bytes, { subset: true })));
  const characterSets = fonts.map((font) => new Set(font.getCharacterSet()));
  function fontFor(text: string): PDFFont {
    const index = characterSets.findIndex((set) => [...text].every((character) => set.has(character.codePointAt(0)!)));
    if (index < 0) throw new Error("PDF_UNSUPPORTED_TEXT");
    return fonts[index];
  }
  const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
  function wrap(text: string, width: number, size: number) {
    const cleaned = text.replace(/[\u0000-\u001f]/g, " ");
    const font = fontFor(cleaned);
    const lines: string[] = [];
    let current = "";
    for (const { segment } of segmenter.segment(cleaned)) {
      if (current && font.widthOfTextAtSize(current + segment, size) > width) { lines.push(current); current = segment.trimStart(); }
      else current += segment;
    }
    lines.push(current);
    return { font, lines };
  }
  const weights = headers.map((header) => /Student|Program|Class|note|date| at/.test(header) ? 2 : 1);
  const totalWeight = weights.reduce((total, weight) => total + weight, 0);
  const widths = weights.map((weight) => 794 * weight / totalWeight);
  let page = document.addPage([842, 595]);
  let position = 0;
  function heading() {
    page.drawText("CollegeBox attendance report", { x: 24, y: 559, font: fonts[0], size: 18 });
    const context = `${metadata.institutionName} | ${metadata.timezone} | ${metadata.generatedAt.toISOString()} | ${metadata.sourceRows} source rows`;
    const wrapped = wrap(context, 794, 8);
    let contextY = 539;
    for (const line of wrapped.lines) { page.drawText(line, { x: 24, y: contextY, font: wrapped.font, size: 8 }); contextY -= 11; }
    const filterLines = wrap(metadata.filters, 794, 8);
    for (const line of filterLines.lines) { page.drawText(line, { x: 24, y: contextY, font: filterLines.font, size: 8 }); contextY -= 11; }
    let horizontal = 24;
    position = contextY - 14;
    const headerCells = headers.map((text, index) => wrap(text, widths[index] - 8, 7.5));
    const height = Math.max(...headerCells.map((cell) => cell.lines.length)) * 10 + 10;
    page.drawRectangle({ x: 24, y: position - height + 5, width: 794, height, color: rgb(0.94, 0.95, 0.97) });
    headerCells.forEach((cell, index) => { cell.lines.forEach((line, lineIndex) => page.drawText(line, { x: horizontal + 4, y: position - lineIndex * 10, font: cell.font, size: 7.5 })); horizontal += widths[index]; });
    position -= height + 5;
  }
  heading();
  for (const row of rows) {
    const cells = row.map((text, index) => wrap(text, widths[index] - 8, 7.5));
    const height = Math.max(...cells.map((cell) => cell.lines.length)) * 10 + 10;
    if (position - height < 30) { page = document.addPage([842, 595]); heading(); }
    let horizontal = 24;
    cells.forEach((cell, index) => { cell.lines.forEach((line, lineIndex) => page.drawText(line, { x: horizontal + 4, y: position - lineIndex * 10, font: cell.font, size: 7.5 })); horizontal += widths[index]; });
    page.drawLine({ start: { x: 24, y: position - height + 6 }, end: { x: 818, y: position - height + 6 }, color: rgb(0.85, 0.87, 0.9), thickness: 0.5 });
    position -= height;
  }
  if (!rows.length) page.drawText("No attendance records match these filters.", { x: 24, y: position, size: 10, font: fonts[0] });
  document.getPages().forEach((reportPage, index) => reportPage.drawText(`Page ${index + 1} of ${document.getPageCount()}`, { x: 24, y: 15, size: 7, font: fonts[0] }));
  return document.save();
}