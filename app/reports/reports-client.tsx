"use client";

import {
  Download,
  FileSpreadsheet,
  FileText,
  Filter,
  RotateCcw,
  BarChart3,
  Rows3,
} from "lucide-react";
import { useState } from "react";
import { ProductShell } from "@/components/product-shell";
import { Button, ButtonLink } from "@/components/ui/button";
import type {
  AttendanceExportFilters,
  AttendanceExportOptions,
} from "@/lib/domain/report-filters";
import type { UserRole } from "@/lib/domain/types";

function downloadHref(
  format: "csv" | "xlsx" | "pdf",
  filters: AttendanceExportFilters,
  view: "detail" | "summary",
) {
  const search = new URLSearchParams({ format, view });
  Object.entries(filters).forEach(([key, value]) => {
    if (value) search.set(key, value);
  });
  return `/api/v1/exports/attendance?${search}`;
}

export function ReportsClient({
  role,
  shellUser,
  recordCount,
  filters,
  options,
  filterError,
}: {
  role: Extract<UserRole, "teacher" | "admin">;
  shellUser: { name: string; detail: string; initials: string };
  recordCount: number;
  filters: AttendanceExportFilters;
  options: AttendanceExportOptions;
  filterError: string | null;
}) {
  const hasFilters = Object.values(filters).some(Boolean);
  const [selectedView, setSelectedView] = useState<"summary" | "detail">("summary");
  const view = filters.status ? "detail" : selectedView;
  return (
    <ProductShell role={role} context="Attendance reporting" user={shellUser}>
      <div className="page-heading">
        <div>
          <span className="eyebrow">Reports</span>
          <h1>
            Download clean,
            <br />
            live data.
          </h1>
          <p>
            Filter authorized database records first, then download the same
            result as CSV, Excel, or PDF.
          </p>
        </div>
      </div>
      <div className="people-page-stack">
        <section className="surface">
          <div className="surface-header">
            <h2>
              <Filter size={18} /> Report filters
            </h2>
            {hasFilters ? (
              <ButtonLink href="/reports" variant="ghost">
                <RotateCcw size={16} /> Clear filters
              </ButtonLink>
            ) : null}
          </div>
          <div className="surface-body">
            <form className="report-filter-grid" action="/reports" method="get">
              {filters.sessionId ? <input type="hidden" name="sessionId" value={filters.sessionId} /> : null}
              <div className="field">
                <label htmlFor="reportProgram">Program</label>
                <select
                  className="select"
                  id="reportProgram"
                  name="programId"
                  defaultValue={filters.programId ?? ""}
                >
                  <option value="">All programs</option>
                  {options.programs.map((option) => (
                    <option key={option.id} value={option.id}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="reportBatch">Batch</label>
                <select
                  className="select"
                  id="reportBatch"
                  name="batchId"
                  defaultValue={filters.batchId ?? ""}
                >
                  <option value="">All batches</option>
                  {options.batches.map((option) => (
                    <option key={option.id} value={option.id}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="reportTerm">Semester</label>
                <select
                  className="select"
                  id="reportTerm"
                  name="termId"
                  defaultValue={filters.termId ?? ""}
                >
                  <option value="">All semesters</option>
                  {options.terms.map((option) => (
                    <option key={option.id} value={option.id}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="reportClass">Class</label>
                <select
                  className="select"
                  id="reportClass"
                  name="classId"
                  defaultValue={filters.classId ?? ""}
                >
                  <option value="">All classes</option>
                  {options.classes.map((option) => (
                    <option key={option.id} value={option.id}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="reportSubject">Subject</label>
                <select
                  className="select"
                  id="reportSubject"
                  name="subjectId"
                  defaultValue={filters.subjectId ?? ""}
                >
                  <option value="">All subjects</option>
                  {options.subjects.map((option) => (
                    <option key={option.id} value={option.id}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="reportFrom">From date</label>
                <input
                  className="input"
                  id="reportFrom"
                  name="from"
                  type="date"
                  defaultValue={filters.from ?? ""}
                />
              </div>
              <div className="field">
                <label htmlFor="reportTo">To date</label>
                <input
                  className="input"
                  id="reportTo"
                  name="to"
                  type="date"
                  defaultValue={filters.to ?? ""}
                />
              </div>
              <div className="field">
                <label htmlFor="reportStatus">Attendance status</label>
                <select
                  className="select"
                  id="reportStatus"
                  name="status"
                  defaultValue={filters.status ?? ""}
                >
                  <option value="">All statuses</option>
                  <option value="PRESENT_VERIFIED">Present — verified</option>
                  <option value="PRESENT_MANUAL">Present — manual</option>
                  <option value="PRESENT_UNVERIFIED">
                    Present — unverified
                  </option>
                  <option value="ABSENT">Absent</option>
                  <option value="NOT_MARKED">Not marked</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="reportStudent">Student</label>
                <input
                  className="input"
                  id="reportStudent"
                  name="student"
                  type="search"
                  defaultValue={filters.student ?? ""}
                  placeholder="Name or roll number"
                />
              </div>
              <button
                className="button button-primary report-filter-submit"
                type="submit"
              >
                <Filter size={17} /> Apply filters
              </button>
            </form>
            {filterError ? (
              <div className="info-panel danger">
                <h3>Filters were not applied</h3>
                <p>{filterError}</p>
              </div>
            ) : null}
          </div>
        </section>

        <div className="dashboard-grid report-layout">
          <section className="surface">
            <div className="surface-header">
              <h2>Available attendance data</h2>
            </div>
            <div className="surface-body form-grid">
              <div className="page-actions" role="group" aria-label="Report view"><Button type="button" variant={view === "summary" ? "primary" : "secondary"} aria-pressed={view === "summary"} onClick={() => setSelectedView("summary")} disabled={Boolean(filters.status)} title="Summaries require all attendance statuses"><BarChart3 size={17} /> Summary</Button><Button type="button" variant={view === "detail" ? "primary" : "secondary"} aria-pressed={view === "detail"} onClick={() => setSelectedView("detail")}><Rows3 size={17} /> Details</Button></div>
              <div className="info-panel">
                <h3>Filtered report preview</h3>
                <p>
                  {filterError
                    ? "Correct the report filters before downloading."
                    : recordCount === 0
                      ? "No authorized attendance records match these filters. Downloads will contain headers only."
                      : `${recordCount} attendance records match and are ready for export.`}
                </p>
              </div>
              {filterError ? null : (
                <div className="export-grid">
                  <ButtonLink
                    href={downloadHref("csv", filters, view)}
                    download
                    prefetch={false}
                    variant="secondary"
                  >
                    <Download size={18} />
                    <span>
                      <strong>CSV</strong>
                      <small>Filtered rows for any tool</small>
                    </span>
                  </ButtonLink>
                  <ButtonLink
                    href={downloadHref("xlsx", filters, view)}
                    download
                    prefetch={false}
                    variant="secondary"
                  >
                    <FileSpreadsheet size={18} />
                    <span>
                      <strong>Excel</strong>
                      <small>Filtered formatted workbook</small>
                    </span>
                  </ButtonLink>
                  <ButtonLink
                    href={downloadHref("pdf", filters, view)}
                    download
                    prefetch={false}
                    variant="secondary"
                  >
                    <FileText size={18} />
                    <span>
                      <strong>PDF</strong>
                      <small>Filtered printable report</small>
                    </span>
                  </ButtonLink>
                </div>
              )}
            </div>
          </section>
          <aside className="surface">
            <div className="surface-header">
              <h2>Included fields</h2>
            </div>
            <div className="surface-body included-list">
              <span>Student name and roll number</span>
              <span>Program, batch, semester, and class</span>
              {view === "summary" ? <><span>Present, absent, and unresolved counts</span><span>Resolved attendance percentage</span></> : <><span>Attendance status and review reason</span><span>Class, check-in, and review timestamps</span></>}
            </div>
          </aside>
        </div>
      </div>
    </ProductShell>
  );
}
