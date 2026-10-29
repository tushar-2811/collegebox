import Form from "next/form";
import { ArrowLeft, Inbox, Search } from "lucide-react";
import { LowAttendanceView } from "@/components/low-attendance-view";
import { PendingSubmitButton } from "@/components/pending-controls";
import { ProductShell } from "@/components/product-shell";
import { ButtonLink } from "@/components/ui/button";
import { requireRole } from "@/lib/auth/session";
import { getAttendanceMinimum } from "@/lib/data/attendance-minimum";
import { getUserContext, shellUser } from "@/lib/data/live";
import { getLowAttendance } from "@/lib/data/low-attendance";
import { decodeKey, getClassReportOptions, type ClassKey } from "@/lib/data/teacher-register";
import { ClassReportPicker } from "@/app/teacher/reports/class-report-picker";

export const metadata = { title: "Low attendance" };

// Administrators' shortage list: choose a class and semester, see every student below the college minimum, download.
// Teachers have the same list as a tab in their Reports.
export default async function LowAttendancePage({ searchParams }: { searchParams: Promise<{ class?: string | string[] }> }) {
  const user = await requireRole("admin");
  const raw = (await searchParams).class;
  const [context, options, minimum] = await Promise.all([getUserContext(user), getClassReportOptions(user), getAttendanceMinimum(user)]);
  const selected = options.find((option) => option.value === raw);
  const list = selected ? await getLowAttendance(user, decodeKey(selected.value, false) as ClassKey) : null;
  return (
    <ProductShell role="admin" context="Low attendance" user={shellUser(user, context.detail)}>
      <div className="page-heading">
        <div>
          <span className="eyebrow">Reports</span>
          <h1>Low attendance.</h1>
          <p>Students below the college minimum of {minimum}% in any subject of one class this semester, with how many classes each needs to recover. Change the minimum in Settings.</p>
        </div>
        <div className="page-actions"><ButtonLink href="/reports" variant="secondary"><ArrowLeft size={18} /> All reports</ButtonLink></div>
      </div>
      <section className="surface">
        <Form className="surface-body form-grid report-picker" action="/reports/low-attendance">
          {options.length ? (
            <>
              <ClassReportPicker options={options.map(({ value, key, batchLabel, programName, termName, className }) => ({ value, key, batchLabel, programName, termName, className }))} initial={selected?.value} />
              <PendingSubmitButton variant="secondary" pendingLabel="Loading list…"><Search size={17} /> Show students</PendingSubmitButton>
            </>
          ) : <div className="empty-state"><div><span className="empty-state-icon"><Inbox size={26} /></span><h3>Nothing to check yet</h3><p>Classes appear here once a teacher closes a session for them.</p></div></div>}
        </Form>
      </section>
      {list && selected ? <LowAttendanceView label={list.label} minimum={list.minimum} students={list.students} rows={list.rows} downloadHref={`/api/v1/reports/low-attendance?${new URLSearchParams({ class: selected.value, format: "xlsx" })}`} /> : null}
    </ProductShell>
  );
}
