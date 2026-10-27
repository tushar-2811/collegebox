import { ArrowLeft, ArrowRight, CalendarCheck2, FileBarChart, Inbox } from "lucide-react";
import { ProductShell } from "@/components/product-shell";
import { ButtonLink } from "@/components/ui/button";
import { HistoryRecord } from "./history-record";
import { DateFilter } from "@/components/date-filter";
import { dayRangeLabel, isFiltered, parseDayRange, today } from "@/lib/domain/date-range";
import { requireRole } from "@/lib/auth/session";
import {
  getStudentAttendance,
  getUserContext,
  shellUser,
} from "@/lib/data/live";

export default async function StudentHistoryPage({ searchParams }: { searchParams: Promise<{ page?: string; from?: string; to?: string }> }) {
  const params = await searchParams;
  const rawPage = Number(params.page);
  const range = parseDayRange(params.from, params.to);
  const page = Number.isSafeInteger(rawPage) && rawPage > 0 && rawPage <= 100000 ? rawPage : 1;
  const user = await requireRole("student");
  const [context, attendance] = await Promise.all([
    getUserContext(user),
    getStudentAttendance(user, page, range),
  ]);
  const shown = attendance.rowTotal;
  const pageHref = (target: number) => `/student/history?${new URLSearchParams({ ...(range.from ? { from: range.from } : {}), ...(range.to ? { to: range.to } : {}), page: String(target) })}`;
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
        {attendance.total > 0 ? <div className="list-filter"><DateFilter range={range} today={today(attendance.timezone)} label="Filter classes by date" /></div> : null}
        {attendance.rows.length === 0 ? (
          <div className="empty-state">
            <div>
              <span className="empty-state-icon">
                <Inbox size={26} />
              </span>
              <h3>{isFiltered(range) ? "No classes on these dates" : "No history yet"}</h3>
              <p>{isFiltered(range) ? "Choose other dates, or All dates to see every class." : "Completed attendance sessions will appear here."}</p>
            </div>
          </div>
        ) : (
          <>
            <div className="surface-header">
              <h2>{shown} {shown === 1 ? "class" : "classes"}{isFiltered(range) ? ` · ${dayRangeLabel(range)}` : ""}</h2>
            </div>
            <div className="surface-body history-list">
              {attendance.rows.map((record) => (
                <HistoryRecord record={record} key={record.id} />
              ))}
            </div>
          </>
        )}
      </section>
      <div className="page-actions">{page > 1 ? <ButtonLink href={pageHref(page - 1)} aria-label="Previous page"><ArrowLeft size={18} /></ButtonLink> : null}<span>Page {page} of {Math.max(1, Math.ceil(shown / 50))}</span>{page * 50 < shown ? <ButtonLink href={pageHref(page + 1)} aria-label="Next page"><ArrowRight size={18} /></ButtonLink> : null}</div>
    </ProductShell>
  );
}
