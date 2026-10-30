import { CalendarCheck2, Inbox, RotateCcw } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import type { RequestState, RequestSummary } from "@/lib/domain/request-status";
import { cn } from "@/lib/utils";

const classLabel: Record<RequestState, string> = { PENDING: "Waiting", APPROVED: "Approved", REJECTED: "Declined" };

function statusText(request: RequestSummary) {
  if (request.status === "PENDING") return request.approved + request.declined ? `${request.pending} still waiting` : `Waiting for ${request.teacher || "your teacher"}`;
  if (request.status === "APPROVED") return "Approved";
  if (request.status === "REJECTED") return "Declined";
  return `${request.approved} of ${request.classes.length} approved`;
}

// Every request the student sent this semester with where it stands: waiting, approved, declined or partly approved,
// the teacher's note, and a way to ask again when a declined class still allows it.
export function RequestStatusList({ requests, timezone }: { requests: RequestSummary[]; timezone: string }) {
  if (!requests.length) {
    return (
      <section className="surface empty-state">
        <div>
          <span className="empty-state-icon"><Inbox size={26} /></span>
          <h3>No requests yet</h3>
          <p>When you ask for an absence to be regularized, you&rsquo;ll see your teacher&rsquo;s decision here.</p>
          <ButtonLink href="/student/regularize" variant="secondary"><CalendarCheck2 size={17} /> Start a request</ButtonLink>
        </div>
      </section>
    );
  }
  const day = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: timezone });
  return (
    <div className="status-list">
      {requests.map((request) => (
        <article className="status-card" key={request.id}>
          <header>
            <div>
              <h3>{request.subject}</h3>
              <span className="record-subtitle">{request.kind}{request.teacher ? ` · ${request.teacher}` : ""} · sent {day.format(request.createdAt)}</span>
            </div>
            <span className={cn("status-pill", request.status.toLowerCase())}>{statusText(request)}</span>
          </header>
          <ul className="status-classes" aria-label="Classes in this request">
            {request.classes.map((entry) => (
              <li key={entry.id} className={entry.status.toLowerCase()}><span className="status-dot" aria-hidden />{day.format(entry.sessionDate)} · {classLabel[entry.status]}</li>
            ))}
          </ul>
          {request.notes.length ? <p className="status-note"><strong>Teacher&rsquo;s note:</strong> {request.notes.join(" · ")}</p> : null}
          {request.canAskAgain ? <ButtonLink className="status-again" variant="ghost" href={`/student/regularize?${new URLSearchParams({ subject: request.subjectKey })}`}><RotateCcw size={15} /> Ask once more</ButtonLink> : null}
        </article>
      ))}
    </div>
  );
}
