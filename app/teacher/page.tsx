import {
  AlertTriangle,
  CalendarCheck,
  CheckCircle2,
  Clock3,
  Inbox,
  Play,
} from "lucide-react";
import { KindChip } from "@/components/kind-chip";
import { LocationWarmUp } from "@/components/location-warm-up";
import { ProductShell } from "@/components/product-shell";
import { ButtonLink } from "@/components/ui/button";
import { MetricCard } from "@/components/ui/metric-card";
import { StatusChip } from "@/components/ui/status-chip";
import { requireRole } from "@/lib/auth/session";
import { DateFilter } from "@/components/date-filter";
import { getTeacherSessionList, getTeacherSessionCounts, getTeacherToday, getUserContext, shellUser } from "@/lib/data/live";
import Link from "next/link";
import { dayRangeLabel, isFiltered, parseDayRange, today } from "@/lib/domain/date-range";
import { countPendingRegularizations } from "@/lib/data/regularization";

export default async function TeacherDashboard({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  const user = await requireRole("teacher");
  const params = await searchParams;
  const range = parseDayRange(params.from, params.to);
  const [context, list, counts, pendingRequests, todaySessions] = await Promise.all([
    getUserContext(user),
    getTeacherSessionList(user, 1, range),
    getTeacherSessionCounts(user),
    countPendingRegularizations(user),
    getTeacherToday(user),
  ]);
  const { sessions, timezone } = list;
  const viewAll = `/teacher/sessions${isFiltered(range) ? `?${new URLSearchParams({ ...(range.from ? { from: range.from } : {}), ...(range.to ? { to: range.to } : {}) })}` : ""}`;
  return (
    <ProductShell
      role="teacher"
      context={context.context}
      user={shellUser(user, context.detail)}
    >
      <LocationWarmUp />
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
      {todaySessions.length ? (
        <section className="today-strip" aria-label="Today's sessions">
          <h2>Today</h2>
          <div className="today-items">
            {todaySessions.map((item) => (
              <Link key={item.id} href={`/teacher/session/${item.id}`} className={`today-item${item.state === "OPEN" ? " live" : ""}`}>
                <span className="today-time">{item.time}{item.state === "OPEN" ? <span className="today-live">Live</span> : null}</span>
                <strong>{item.title}</strong>
                <span className="record-subtitle">{item.className} · {item.sessionType === "LAB" ? (item.labGroupName ? `Lab · ${item.labGroupName}` : "Lab") : "Lecture"}</span>
                <span className="today-count">{item.present} / {item.total} present</span>
              </Link>
            ))}
          </div>
        </section>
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
        {counts.total > 0 ? <div className="surface-header"><h2>Recent sessions{isFiltered(range) ? ` · ${dayRangeLabel(range)}` : ""}</h2><ButtonLink href={viewAll} variant="ghost">View all</ButtonLink></div> : null}
        {counts.total > 0 ? <div className="list-filter"><DateFilter range={range} today={today(timezone)} label="Filter recent sessions by date" /></div> : null}
        {sessions.length === 0 && isFiltered(range) ? (
          <div className="empty-state"><div><span className="empty-state-icon"><Inbox size={26} /></span><h3>No sessions on these dates</h3><p>Choose other dates, or All dates to see your recent sessions.</p></div></div>
        ) : sessions.length === 0 ? (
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
                            timeZone: timezone,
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
