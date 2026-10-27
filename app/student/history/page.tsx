import { ArrowLeft, ArrowRight, CalendarCheck2, FileBarChart, Inbox } from "lucide-react";
import { ProductShell } from "@/components/product-shell";
import { ButtonLink } from "@/components/ui/button";
import { HistoryRecord } from "./history-record";
import { requireRole } from "@/lib/auth/session";
import {
  getStudentAttendance,
  getUserContext,
  shellUser,
} from "@/lib/data/live";

export default async function StudentHistoryPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const rawPage = Number((await searchParams).page);
  const page = Number.isSafeInteger(rawPage) && rawPage > 0 && rawPage <= 100000 ? rawPage : 1;
  const user = await requireRole("student");
  const [context, attendance] = await Promise.all([
    getUserContext(user),
    getStudentAttendance(user, page),
  ]);
  return (
    <ProductShell
      role="student"
      context={context.context}
      user={shellUser(user, context.detail)}
    >
      <div className="page-heading">
        <div>
          <span className="eyebrow">Your record</span>
          <h1>Attendance history.</h1>
          <p>Marked absent for a class you attended? Request regularization and your teacher can mark you present.</p>
        </div>
        <div className="page-actions">
          <ButtonLink href="/student/regularize" variant="secondary">
            <CalendarCheck2 size={18} /> Regularize by date
          </ButtonLink>
          <ButtonLink href="/student" variant="secondary">
            <FileBarChart size={18} /> Semester report
          </ButtonLink>

        </div>
      </div>
      <section className="surface">
        {attendance.rows.length === 0 ? (
          <div className="empty-state">
            <div>
              <span className="empty-state-icon">
                <Inbox size={26} />
              </span>
              <h3>No history yet</h3>
              <p>Completed attendance sessions will appear here.</p>
            </div>
          </div>
        ) : (
          <>
            <div className="surface-header">
              <h2>{attendance.total} records</h2>
            </div>
            <div className="surface-body history-list">
              {attendance.rows.map((record) => (
                <HistoryRecord record={record} key={record.id} />
              ))}
            </div>
          </>
        )}
      </section>
      <div className="page-actions">{page > 1 ? <ButtonLink href={`/student/history?page=${page - 1}`} aria-label="Previous page"><ArrowLeft size={18} /></ButtonLink> : null}<span>Page {page} of {Math.max(1, Math.ceil(attendance.total / 50))}</span>{page * 50 < attendance.total ? <ButtonLink href={`/student/history?page=${page + 1}`} aria-label="Next page"><ArrowRight size={18} /></ButtonLink> : null}</div>
    </ProductShell>
  );
}
