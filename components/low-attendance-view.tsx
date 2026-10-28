import { CheckCircle2 } from "lucide-react";
import { ExcelDownloadButton } from "@/components/excel-download-button";
import type { ShortageRow } from "@/lib/domain/class-reports";
import { percentageText } from "@/lib/domain/reports";

// The shortage list for one class: each student below the minimum, the subjects they're short in (with the classes in
// a row needed to recover) and their overall attendance, plus the Excel download.
export function LowAttendanceView({ label, minimum, students, rows, downloadHref }: { label: string; minimum: number; students: number; rows: ShortageRow[]; downloadHref: string }) {
  return (
    <section className="surface">
      <div className="surface-header"><h2>{rows.length ? `${rows.length} of ${students} ${students === 1 ? "student" : "students"} below ${minimum}%` : `Everyone is at ${minimum}% or above`} · {label}</h2></div>
      {rows.length ? (
        <>
          <div className="data-table-wrap">
            <table className="data-table shortage-table">
              <thead><tr><th>Student</th><th>Below {minimum}% in</th><th>Overall</th></tr></thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.student.id}>
                    <td data-label="Student"><strong>{row.student.name}</strong><span className="record-subtitle">{row.student.rollNumber}</span></td>
                    <td data-label={`Below ${minimum}% in`}>
                      {row.subjects.length ? (
                        <ul className="shortage-subjects">
                          {row.subjects.map((subject) => <li key={subject.label}><span>{subject.label}</span> <b>{percentageText(subject.percentage)}</b> <span className="record-subtitle">{subject.present}/{subject.total} · {subject.mustAttend === null ? `can't reach ${minimum}%` : `attend next ${subject.mustAttend}`}</span></li>)}
                        </ul>
                      ) : <span className="record-subtitle">Overall only</span>}
                    </td>
                    <td data-label="Overall"><span className={`attendance-rate ${row.overallBelow ? "low" : ""}`}>{percentageText(row.overall.percentage)}</span><span className="record-subtitle">{row.overall.present}/{row.overall.total}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="surface-body page-actions"><ExcelDownloadButton href={downloadHref}>Download Excel</ExcelDownloadButton></div>
        </>
      ) : <div className="empty-state"><div><span className="empty-state-icon"><CheckCircle2 size={26} /></span><h3>No shortages</h3><p>No student in this class is below the college minimum of {minimum}% in any subject.</p></div></div>}
    </section>
  );
}
