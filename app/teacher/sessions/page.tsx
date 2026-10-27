import { ArrowLeft, ArrowRight, CalendarCheck, Inbox, Play } from "lucide-react";
import { KindChip } from "@/components/kind-chip";
import { ProductShell } from "@/components/product-shell";
import { ButtonLink } from "@/components/ui/button";
import { requireRole } from "@/lib/auth/session";
import { DateFilter } from "@/components/date-filter";
import { getTeacherSessionList, getTeacherSessionCounts, getUserContext, shellUser } from "@/lib/data/live";
import { dayRangeLabel, isFiltered, parseDayRange, today } from "@/lib/domain/date-range";

export default async function TeacherSessionsPage({ searchParams }: { searchParams: Promise<{ page?: string; from?: string; to?: string }> }) {
  const params = await searchParams;
  const rawPage = Number(params.page);
  const range = parseDayRange(params.from, params.to);
  const page = Number.isSafeInteger(rawPage) && rawPage > 0 && rawPage <= 100000 ? rawPage : 1;
  const user = await requireRole("teacher");
  const [context, list, counts] = await Promise.all([
    getUserContext(user),
    getTeacherSessionList(user, page, range),
    getTeacherSessionCounts(user),
  ]);
  const { sessions, total, timezone } = list;
  const pageHref = (target: number) => `/teacher/sessions?${new URLSearchParams({ ...(range.from ? { from: range.from } : {}), ...(range.to ? { to: range.to } : {}), page: String(target) })}`;
  return (
    <ProductShell
      role="teacher"
      context="Session archive"
      user={shellUser(user, context.detail)}
    >
      <div className="page-heading">
        <div>
          <span className="eyebrow">Your classes</span>
          <h1>Attendance sessions.</h1>
          <p>Only sessions created by your authenticated account are shown.</p>
        </div>
        <div className="page-actions">
          <ButtonLink href="/teacher/start">
            <Play size={18} /> New session
          </ButtonLink>
        </div>
      </div>
      <section className="surface">
        {counts.total > 0 ? <div className="list-filter"><DateFilter range={range} today={today(timezone)} label="Filter sessions by date" /></div> : null}
        {sessions.length === 0 ? (
          <div className="empty-state">
            <div>
              <span className="empty-state-icon">
                <Inbox size={26} />
              </span>
              <h3>{isFiltered(range) ? "No sessions on these dates" : "No stored sessions"}</h3>
              <p>{isFiltered(range) ? "Choose other dates, or All dates to see every session." : "Your first attendance session will appear here."}</p>
            </div>
          </div>
        ) : (
          <>
            <div className="surface-header">
              <h2>{total} {total === 1 ? "session" : "sessions"}{isFiltered(range) ? ` · ${dayRangeLabel(range)}` : ""}</h2>
            </div>
            <div className="surface-body record-list">
              {sessions.map((session) => (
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
                        session.openedAt instanceof Date
                          ? session.openedAt.toLocaleString("en-IN", {
                              dateStyle: "medium",
                              timeStyle: "short",
                              timeZone: timezone,
                            })
                          : "",
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </div>
                  </div>
                  <div className="record-subtitle">{String(session.state)}</div>
                  <ButtonLink
                    href={`/teacher/session/${session._id.toString()}`}
                    variant="ghost"
                  >
                    <CalendarCheck size={16} /> Open
                  </ButtonLink>
                </div>
              ))}
            </div>
          </>
        )}
      </section>
      <div className="page-actions">{page > 1 ? <ButtonLink href={pageHref(page - 1)} aria-label="Previous page"><ArrowLeft size={18} /></ButtonLink> : null}<span>Page {page} of {Math.max(1, Math.ceil(total / 50))}</span>{page * 50 < total ? <ButtonLink href={pageHref(page + 1)} aria-label="Next page"><ArrowRight size={18} /></ButtonLink> : null}</div>
    </ProductShell>
  );
}
