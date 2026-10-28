import { ArrowLeft, ArrowRight, CalendarCheck2, CalendarDays, FileBarChart, Inbox, List } from "lucide-react";
import { ProductShell } from "@/components/product-shell";
import { ButtonLink } from "@/components/ui/button";
import { HistoryRecord } from "./history-record";
import { DateFilter } from "@/components/date-filter";
import { SubjectFilter } from "@/components/subject-filter";
import { dayRangeLabel, isFiltered, parseDayRange, parseMonth, today } from "@/lib/domain/date-range";
import { PendingLink } from "@/components/pending-controls";
import { getStudentMonth } from "@/lib/data/student-calendar";
import { cn } from "@/lib/utils";
import { MonthCalendar } from "./month-calendar";
import { requireRole } from "@/lib/auth/session";
import {
  getStudentAttendance,
  getUserContext,
  shellUser,
} from "@/lib/data/live";

export default async function StudentHistoryPage({ searchParams }: { searchParams: Promise<{ page?: string; from?: string; to?: string; subject?: string; view?: string; month?: string }> }) {
  const params = await searchParams;
  const rawPage = Number(params.page);
  const range = parseDayRange(params.from, params.to);
  const subjectId = typeof params.subject === "string" ? params.subject : null;
  const page = Number.isSafeInteger(rawPage) && rawPage > 0 && rawPage <= 100000 ? rawPage : 1;
  const user = await requireRole("student");
  const [context, attendance] = await Promise.all([
    getUserContext(user),
    getStudentAttendance(user, page, range, subjectId),
  ]);
  const calendar = params.view === "calendar";
  const todayValue = today(attendance.timezone);
  const month = parseMonth(params.month, todayValue);
  const monthDays = calendar ? await getStudentMonth(user, month, subjectId) : {};
  // Links within History keep the chosen subject; the calendar also keeps its month.
  const historyHref = (extra: Record<string, string>) => `/student/history?${new URLSearchParams({ ...(subjectId ? { subject: subjectId } : {}), ...extra })}`;
  const shown = attendance.rowTotal;
  const subject = attendance.subjects.find((option) => option.id === subjectId) ?? null;
  const filtered = isFiltered(range) || Boolean(subjectId);
  const pageHref = (target: number) => `/student/history?${new URLSearchParams({ ...(range.from ? { from: range.from } : {}), ...(range.to ? { to: range.to } : {}), ...(subjectId ? { subject: subjectId } : {}), page: String(target) })}`;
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
      {attendance.total > 0 ? (
        <nav className="report-tabs" aria-label="History view">
          <PendingLink className={cn("report-tab", !calendar && "active")} aria-current={!calendar ? "page" : undefined} href={historyHref({})}><List size={16} /> List</PendingLink>
          <PendingLink className={cn("report-tab", calendar && "active")} aria-current={calendar ? "page" : undefined} href={historyHref({ view: "calendar", month })}><CalendarDays size={16} /> Calendar</PendingLink>
        </nav>
      ) : null}
      {calendar ? (
        <section className="surface">
          {attendance.subjects.length > 1 ? <div className="list-filter"><SubjectFilter subjects={attendance.subjects} value={subjectId} /></div> : null}
          <MonthCalendar month={month} today={todayValue} days={monthDays} href={historyHref} />
        </section>
      ) : null}
      {!calendar ? <section className="surface">
        {attendance.total > 0 ? <div className="list-filter">{attendance.subjects.length > 1 ? <SubjectFilter subjects={attendance.subjects} value={subjectId} /> : null}<DateFilter range={range} today={todayValue} label="Filter classes by date" /></div> : null}
        {attendance.rows.length === 0 ? (
          <div className="empty-state">
            <div>
              <span className="empty-state-icon">
                <Inbox size={26} />
              </span>
              <h3>{filtered ? (subjectId && !isFiltered(range) ? "No classes in this subject yet" : "No classes match these filters") : "No history yet"}</h3>
              <p>{filtered ? "Choose another subject or other dates, or clear the filters to see every class." : "Completed attendance sessions will appear here."}</p>
            </div>
          </div>
        ) : (
          <>
            <div className="surface-header">
              <h2>{shown} {shown === 1 ? "class" : "classes"}{subject ? ` · ${subject.name}` : ""}{isFiltered(range) ? ` · ${dayRangeLabel(range)}` : ""}</h2>
            </div>
            <div className="surface-body history-list">
              {attendance.rows.map((record) => (
                <HistoryRecord record={record} key={record.id} />
              ))}
            </div>
          </>
        )}
      </section> : null}
      {!calendar ? <div className="page-actions">{page > 1 ? <ButtonLink href={pageHref(page - 1)} aria-label="Previous page"><ArrowLeft size={18} /></ButtonLink> : null}<span>Page {page} of {Math.max(1, Math.ceil(shown / 50))}</span>{page * 50 < shown ? <ButtonLink href={pageHref(page + 1)} aria-label="Next page"><ArrowRight size={18} /></ButtonLink> : null}</div> : null}
    </ProductShell>
  );
}
