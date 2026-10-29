import type { ReactNode } from "react";
import { percentageText } from "@/lib/domain/reports";

// note: a short line under the percentage, such as how many more classes can be missed.
export type AttendanceTableRow = { key: string; label: string; detail?: string; present: number; total: number; percentage: number | null; note?: { text: string; tone: "ok" | "warning" | "danger" }; action?: ReactNode };

// Present / total classes per row, with an optional bold overall row. Used by student and teacher reports. Rates
// under the college minimum are shown in red.
export function AttendanceTable({ rows, overall, firstColumn, actionColumn, minimum = 75 }: { rows: AttendanceTableRow[]; overall?: AttendanceTableRow; firstColumn: string; actionColumn?: string; minimum?: number }) {
  const showActions = Boolean(actionColumn) && rows.some((row) => row.action);
  return (
    <div className="data-table-wrap">
      <table className="data-table attendance-table">
        <thead>
          <tr><th scope="col">{firstColumn}</th><th scope="col">Present</th><th scope="col">Total classes</th><th scope="col">Attendance</th>{showActions ? <th scope="col" className="attendance-action-col">{actionColumn}</th> : null}</tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key}>
              <th scope="row"><span className="attendance-table-label">{row.label}</span>{row.detail ? <span className="attendance-table-detail">{row.detail}</span> : null}{row.note ? <span className={`attendance-note attendance-note-inline ${row.note.tone}`}>{row.note.text}</span> : null}</th>
              <td data-label="Present">{row.present}</td>
              <td data-label="Total classes">{row.total}</td>
              <td data-label="Attendance"><span className={`attendance-rate ${row.percentage !== null && row.percentage < minimum ? "low" : ""}`}>{percentageText(row.percentage)}</span>{row.note ? <span className={`attendance-note ${row.note.tone}`}>{row.note.text}</span> : null}</td>
              {showActions ? <td className="attendance-action-col">{row.action}</td> : null}
            </tr>
          ))}
        </tbody>
        {overall ? (
          <tfoot>
            <tr>
              <th scope="row">{overall.label}{overall.note ? <span className={`attendance-note attendance-note-inline ${overall.note.tone}`}>{overall.note.text}</span> : null}</th>
              <td data-label="Present">{overall.present}</td>
              <td data-label="Total classes">{overall.total}</td>
              <td data-label="Attendance"><span className={`attendance-rate ${overall.percentage !== null && overall.percentage < minimum ? "low" : ""}`}>{percentageText(overall.percentage)}</span>{overall.note ? <span className={`attendance-note ${overall.note.tone}`}>{overall.note.text}</span> : null}</td>
              {showActions ? <td className="attendance-action-col" /> : null}
            </tr>
          </tfoot>
        ) : null}
      </table>
    </div>
  );
}
