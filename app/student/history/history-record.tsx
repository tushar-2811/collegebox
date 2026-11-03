import { KindChip } from "@/components/kind-chip";
import { StatusChip } from "@/components/ui/status-chip";
import type { LiveAttendanceRow } from "@/lib/data/live";
import { RequestRegularization } from "./request-regularization";

export function HistoryRecord({ record }: { record: LiveAttendanceRow }) {
  // The class code often repeats the class name (for example "CSE-1"), so show it only when it adds information.
  // The program is the same on every row, so only the class and semester are shown.
  const details = [record.subjectName ? record.className : null, record.classCode !== record.className ? record.classCode : null, record.termName].filter(Boolean).join(" · ");
  const declined = record.regularization?.status === "REJECTED";
  return (
    <article className="history-record">
      <div className="history-record-main">
        <div className="history-record-heading">
          <h3 className="record-title">{record.subjectName ?? record.className} <KindChip sessionType={record.sessionType} labGroupName={record.labGroupName} /></h3>
          <span className="history-record-date">{record.date}</span>
        </div>
        <p className="record-subtitle">
          {details}
          {record.time !== "—" ? <span className="history-record-time">Checked in {record.time}</span> : null}
        </p>
      </div>
      <div className="history-record-status">
        <StatusChip status={record.status} />
        {record.regularized ? <StatusChip status="REGULARIZED" /> : null}
        {record.regularization?.status === "PENDING" ? <StatusChip status="REGULARIZATION_PENDING" /> : null}
      </div>
      {record.explanation ? <p className="history-record-why">{record.explanation}</p> : null}
      {declined ? (
        <p className="history-record-note"><strong>Teacher declined:</strong> {record.regularization?.decisionNote}</p>
      ) : null}
      {record.canRequestRegularization ? (
        <div className="history-record-action">
          <RequestRegularization
            recordId={record.id}
            label={[record.subjectName, record.className, record.classCode !== record.className ? record.classCode : null, record.date].filter(Boolean).join(" · ")}
            retry={declined}
          />
        </div>
      ) : null}
    </article>
  );
}
