import { Inbox } from "lucide-react";
import { ProductShell } from "@/components/product-shell";
import { StatusChip } from "@/components/ui/status-chip";
import { requireRole } from "@/lib/auth/session";
import { getUserContext, shellUser } from "@/lib/data/live";
import { getTeacherRegularizationRequests } from "@/lib/data/regularization";
import { PendingRequests } from "./requests-client";

export default async function TeacherRequestsPage() {
  const user = await requireRole("teacher");
  const [context, requests] = await Promise.all([getUserContext(user), getTeacherRegularizationRequests(user)]);
  return (
    <ProductShell role="teacher" context={context.context} user={shellUser(user, context.detail)}>
      <div className="page-heading">
        <div>
          <span className="eyebrow">Attendance regularization</span>
          <h1>Requests.</h1>
          <p>Students who were marked absent in your sessions can ask to be marked present. Approving changes that session&rsquo;s record to present and tags it as regularized.</p>
        </div>
      </div>

      <section className="surface">
        <div className="surface-header"><h2>Waiting for you ({requests.pending.length})</h2></div>
        <div className="surface-body">
          {requests.pending.length === 0 ? (
            <div className="empty-state">
              <div>
                <span className="empty-state-icon"><Inbox size={26} /></span>
                <h3>No pending requests</h3>
                <p>New regularization requests from your students will appear here.</p>
              </div>
            </div>
          ) : (
            <PendingRequests requests={requests.pending} />
          )}
        </div>
      </section>

      {requests.decided.length ? (
        <section className="surface">
          <div className="surface-header"><h2>Recently decided</h2></div>
          <div className="surface-body record-list">
            {requests.decided.map((request) => (
              <div className="record-row" key={request.id}>
                <div>
                  <div className="record-title">{request.studentName}{request.rollNumber ? ` · ${request.rollNumber}` : ""}</div>
                  <div className="record-subtitle">{[request.subjectName, request.className, `Session ${request.sessionDate}`].filter(Boolean).join(" · ")}</div>
                  {request.decisionNote ? <p className="record-note">Note: {request.decisionNote}</p> : null}
                </div>
                <div className="record-subtitle">{request.decidedAt}</div>
                <StatusChip status={request.status === "APPROVED" ? "REGULARIZED" : "ABSENT"} />
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </ProductShell>
  );
}
