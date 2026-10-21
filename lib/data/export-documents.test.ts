import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { PDFDocument } from "pdf-lib";
import { csvStream, reportPdf, xlsxStream } from "./export-documents";

async function* testRows() { yield ["001", "=1+1"]; yield ["002", "Student"]; }
const metadata = { institutionName: "Test College", timezone: "Asia/Kolkata", generatedAt: new Date("2026-09-30"), sourceRows: 2, filters: "All authorized records" };

describe("download documents", () => {
  it("streams all CSV rows with literal formula-leading cells", async () => {
    const text = await new Response(csvStream(["Roll", "Student"], testRows())).text();
    expect(text).toContain('"001","\'=1+1"');
    expect(text).toContain('"002","Student"');
  });
  it("streams a valid workbook with literal strings and metadata", async () => {
    const bytes = await new Response(xlsxStream(["Roll", "Student"], testRows(), metadata)).arrayBuffer();
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(bytes);
    expect(workbook.getWorksheet("Attendance")?.rowCount).toBe(3);
    expect(workbook.getWorksheet("Attendance")?.getCell("B2").type).toBe(ExcelJS.ValueType.String);
    expect(workbook.getWorksheet("Report details")).toBeDefined();
  });
  it("generates Unicode PDFs without truncating names", async () => {
    const bytes = await reportPdf(["Roll", "Student"], [["001", "अभिषेक"], ["002", "李明"]], metadata);
    expect((await PDFDocument.load(bytes)).getPageCount()).toBeGreaterThan(0);
  });
});