import { ArrowLeft, ArrowRight, CalendarCheck, Inbox, Play } from "lucide-react";
import { KindChip } from "@/components/kind-chip";
import { ProductShell } from "@/components/product-shell";
import { ButtonLink } from "@/components/ui/button";
import { requireRole } from "@/lib/auth/session";
import { getTeacherSessions, getTeacherSessionCounts, getUserContext, shellUser } from "@/lib/data/live";

export default async function TeacherSessionsPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const rawPage = Number((await searchParams).page);
  const page = Number.isSafeInteger(rawPage) && rawPage > 0 && rawPage <= 100000 ? rawPage : 1;
  const user = await requireRole("teacher");
  const [context, sessions, counts] = await Promise.all([
    getUserContext(user),
    getTeacherSessions(user, page),
    getTeacherSessionCounts(user),
  ]);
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
        {sessions.length === 0 ? (
          <div className="empty-state">
            <div>
              <span className="empty-state-icon">
                <Inbox size={26} />
              </span>
              <h3>No stored sessions</h3>
              <p>Your first attendance session will appear here.</p>
            </div>
          </div>
        ) : (
          <>
            <div className="surface-header">
              <h2>{counts.total} sessions</h2>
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
                              timeZone: "Asia/Kolkata",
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
      <div className="page-actions">{page > 1 ? <ButtonLink href={`/teacher/sessions?page=${page - 1}`} aria-label="Previous page"><ArrowLeft size={18} /></ButtonLink> : null}<span>Page {page} of {Math.max(1, Math.ceil(counts.total / 50))}</span>{page * 50 < counts.total ? <ButtonLink href={`/teacher/sessions?page=${page + 1}`} aria-label="Next page"><ArrowRight size={18} /></ButtonLink> : null}</div>
    </ProductShell>
  );
}
