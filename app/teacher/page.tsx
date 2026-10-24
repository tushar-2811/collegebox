import {
  AlertTriangle,
  CalendarCheck,
  CheckCircle2,
  Clock3,
  Inbox,
  Play,
} from "lucide-react";
import { KindChip } from "@/components/kind-chip";
import { ProductShell } from "@/components/product-shell";
import { ButtonLink } from "@/components/ui/button";
import { MetricCard } from "@/components/ui/metric-card";
import { StatusChip } from "@/components/ui/status-chip";
import { requireRole } from "@/lib/auth/session";
import { getTeacherSessions, getTeacherSessionCounts, getUserContext, shellUser } from "@/lib/data/live";
import { countPendingRegularizations } from "@/lib/data/regularization";

export default async function TeacherDashboard() {
  const user = await requireRole("teacher");
  const [context, sessions, counts, pendingRequests] = await Promise.all([
    getUserContext(user),
    getTeacherSessions(user),
    getTeacherSessionCounts(user),
    countPendingRegularizations(user),
  ]);
  return (
    <ProductShell
      role="teacher"
      context={context.context}
      user={shellUser(user, context.detail)}
    >
      <div className="page-heading">
        <div>
          <span className="eyebrow">Your teaching record</span>
          <h1>
            Welcome,
            <br />
            {user.name}.
          </h1>
          <p>
            Sessions and attendance totals below are loaded from your database
            records.
          </p>
        </div>
        <div className="page-actions">
          <ButtonLink href="/teacher/start" size="large">
            <Play size={19} /> Start attendance
          </ButtonLink>
        </div>
      </div>
      {pendingRequests > 0 ? (
        <div className="info-panel warning request-banner" role="status">
          <div>
            <h3>{pendingRequests} regularization {pendingRequests === 1 ? "request" : "requests"} waiting</h3>
            <p>Students marked absent in your sessions have asked to be marked present.</p>
          </div>
          <ButtonLink href="/teacher/requests" variant="secondary">Review requests</ButtonLink>
        </div>
      ) : null}
      <section className="metric-grid">
        <MetricCard
          label="All sessions"
          value={String(counts.total)}
          detail="Created by your account"
          accent="indigo"
          icon={CalendarCheck}
        />
        <MetricCard
          label="Completed"
          value={String(counts.closed)}
          detail="Closed and stored"
          accent="mint"
          icon={CheckCircle2}
        />
        <MetricCard
          label="Open now"
          value={String(counts.open)}
          detail="Accepting check-ins"
          accent="sun"
          icon={Clock3}
        />
        <MetricCard
          label="Awaiting review"
          value={String(counts.review)}
          detail="Open a session for roster details"
          accent="berry"
          icon={AlertTriangle}
        />
      </section>
      <section className="surface">
        {sessions.length === 0 ? (
          <div className="empty-state">
            <div>
              <span className="empty-state-icon">
                <Inbox size={26} />
              </span>
              <h3>No sessions yet</h3>
              <p>
                Select an active program, batch, semester, and class to start
                attendance.
              </p>
              <ButtonLink href="/teacher/start">Choose a class</ButtonLink>
            </div>
          </div>
        ) : (
          <>
            <div className="surface-header">
              <h2>Recent sessions</h2>
              <ButtonLink href="/teacher/sessions" variant="ghost">
                View all
              </ButtonLink>
            </div>
            <div className="surface-body record-list">
              {sessions.slice(0, 8).map((session) => (
                <div className="record-row" key={session._id.toString()}>
                  <div>
                    <div className="record-title">
                      {[session.subjectName, session.className ?? "Class"].filter(Boolean).join(" · ")} <KindChip sessionType={session.sessionType} labGroupName={session.labGroupName} />
                    </div>
                    <div className="record-subtitle">
                      {[
                        session.programName,
                        session.batchLabel,
                        session.termName,
                      ]
                        .filter(Boolean)
                        .join(" · ")}{" "}
                      ·{" "}
                      {session.openedAt instanceof Date
                        ? session.openedAt.toLocaleString("en-IN", {
                            dateStyle: "medium",
                            timeStyle: "short",
                            timeZone: "Asia/Kolkata",
                          })
                        : ""}
                    </div>
                  </div>
                  <div className="record-subtitle">
                    {session.state === "OPEN"
                      ? "Accepting check-ins"
                      : "Closed"}
                  </div>
                  <ButtonLink
                    href={`/teacher/session/${session._id.toString()}`}
                    variant="ghost"
                  >
                    <StatusChip
                      compact
                      status={
                        session.state === "OPEN"
                          ? "PRESENT_UNVERIFIED"
                          : "PRESENT_VERIFIED"
                      }
                    />
                  </ButtonLink>
                </div>
              ))}
            </div>
          </>
        )}
      </section>
    </ProductShell>
  );
}
