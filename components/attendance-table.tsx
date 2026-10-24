import type { ReactNode } from "react";
import { percentageText } from "@/lib/domain/reports";

export type AttendanceTableRow = { key: string; label: string; detail?: string; present: number; total: number; percentage: number | null; action?: ReactNode };

// Present / total classes per row, with an optional bold overall row. Used by student and teacher reports.
export function AttendanceTable({ rows, overall, firstColumn, actionColumn }: { rows: AttendanceTableRow[]; overall?: AttendanceTableRow; firstColumn: string; actionColumn?: string }) {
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
              <th scope="row"><span className="attendance-table-label">{row.label}</span>{row.detail ? <span className="attendance-table-detail">{row.detail}</span> : null}{showActions && row.action ? <span className="attendance-action-inline">{row.action}</span> : null}</th>
              <td>{row.present}</td>
              <td>{row.total}</td>
              <td><span className={`attendance-rate ${row.percentage !== null && row.percentage < 75 ? "low" : ""}`}>{percentageText(row.percentage)}</span></td>
              {showActions ? <td className="attendance-action-col">{row.action}</td> : null}
            </tr>
          ))}
        </tbody>
        {overall ? (
          <tfoot>
            <tr>
              <th scope="row">{overall.label}</th>
              <td>{overall.present}</td>
              <td>{overall.total}</td>
              <td><span className={`attendance-rate ${overall.percentage !== null && overall.percentage < 75 ? "low" : ""}`}>{percentageText(overall.percentage)}</span></td>
              {showActions ? <td className="attendance-action-col" /> : null}
            </tr>
          </tfoot>
        ) : null}
      </table>
    </div>
  );
}
