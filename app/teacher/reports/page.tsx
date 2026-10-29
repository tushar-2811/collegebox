import Form from "next/form";
import { Inbox, Search } from "lucide-react";
import { AttendanceTable } from "@/components/attendance-table";
import { ProductShell } from "@/components/product-shell";
import { ExcelDownloadButton } from "@/components/excel-download-button";
import { PendingLink, PendingSubmitButton } from "@/components/pending-controls";
import { requireRole } from "@/lib/auth/session";
import { getUserContext, shellUser } from "@/lib/data/live";
import { getAttendanceMinimum } from "@/lib/data/attendance-minimum";
import { getLowAttendance } from "@/lib/data/low-attendance";
import { LowAttendanceView } from "@/components/low-attendance-view";
import { decodeKey, getClassReportOptions, getClassSemesterReport, getTeacherRegister, getTeacherRegisterOptions, type ClassKey, type RegisterKey } from "@/lib/data/teacher-register";
import { percentageText } from "@/lib/domain/reports";
import { labsHeldText, subjectColumnLabel } from "@/lib/domain/class-reports";
import { cn } from "@/lib/utils";
import { ClassReportPicker } from "./class-report-picker";

type Search = { tab?: string; class?: string; from?: string; to?: string };

function value(input: string | string[] | undefined) {
  return typeof input === "string" ? input : undefined;
}

const isoDate = (input?: string) => (input && /^\d{4}-\d{2}-\d{2}$/.test(input) ? input : undefined);

export default async function TeacherReportsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireRole("teacher");
  const raw = await searchParams;
  const search: Search = { tab: value(raw.tab), class: value(raw.class), from: isoDate(value(raw.from)), to: isoDate(value(raw.to)) };
  const tab = search.tab === "class" || search.tab === "low" ? search.tab : "register";
  const [context, registerOptions, classOptions, minimum] = await Promise.all([getUserContext(user), getTeacherRegisterOptions(user), getClassReportOptions(user), getAttendanceMinimum(user)]);
  const options = tab === "register" ? registerOptions : classOptions;
  const selected = options.find((option) => option.value === search.class);
  const register = tab === "register" && selected ? await getTeacherRegister(user, decodeKey(selected.value, true) as RegisterKey, { from: search.from, to: search.to }) : null;
  const classReport = tab === "class" && selected ? await getClassSemesterReport(user, decodeKey(selected.value, false) as ClassKey) : null;
  const lowAttendance = tab === "low" && selected ? await getLowAttendance(user, decodeKey(selected.value, false) as ClassKey) : null;
  const query = new URLSearchParams({ class: selected?.value ?? "", ...(tab === "register" && search.from ? { from: search.from } : {}), ...(tab === "register" && search.to ? { to: search.to } : {}) }).toString();
  const downloadPath = tab === "register" ? "/api/v1/reports/register" : tab === "low" ? "/api/v1/reports/low-attendance" : "/api/v1/reports/class-semester";

  return (
    <ProductShell role="teacher" context={context.context} user={shellUser(user, context.detail)}>
      <div className="page-heading">
        <div>
          <span className="eyebrow">Attendance reports</span>
          <h1>Download attendance.</h1>
          <p>Choose a class, preview the totals, then download Excel. Classes awaiting your review count as absent until approved.</p>
        </div>
      </div>
      <nav className="report-tabs" aria-label="Report type">
        <PendingLink className={cn("report-tab", tab === "register" && "active")} aria-current={tab === "register" ? "page" : undefined} href="/teacher/reports?tab=register">My class register</PendingLink>
        <PendingLink className={cn("report-tab", tab === "class" && "active")} aria-current={tab === "class" ? "page" : undefined} href="/teacher/reports?tab=class">Class semester report</PendingLink>
        <PendingLink className={cn("report-tab", tab === "low" && "active")} aria-current={tab === "low" ? "page" : undefined} href="/teacher/reports?tab=low">Low attendance</PendingLink>
      </nav>
      <section className="surface">
        <Form className="surface-body form-grid report-picker" action="/teacher/reports">
          <input type="hidden" name="tab" value={tab} />
          <p className="record-note">{tab === "register" ? "Your sessions for one subject of one class: a date-by-date register with totals, in Excel." : tab === "low" ? `Students below the college minimum of ${minimum}% in any subject of one class this semester, with how many classes they need to recover. Downloads are recorded in the audit log.` : "Every subject of one class for the whole semester, including other teachers' subjects. Each download is recorded in the college audit log."}</p>
          {options.length ? (
            <>
              {tab !== "register" ? <ClassReportPicker options={classOptions.map(({ value, key, batchLabel, programName, termName, className }) => ({ value, key, batchLabel, programName, termName, className }))} initial={selected?.value} /> : (
                <div className="field">
                  <label htmlFor="reportClass">Class and subject</label>
                  <select className="select" id="reportClass" name="class" defaultValue={selected?.value ?? ""} required>
                    <option value="" disabled>Choose a class and subject you taught</option>
                    {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                  </select>
                </div>
              )}
              {tab === "register" ? (
                <div className="two-column-fields">
                  <div className="field"><label htmlFor="reportFrom">From (optional)</label><input className="input" id="reportFrom" name="from" type="date" defaultValue={search.from} /></div>
                  <div className="field"><label htmlFor="reportTo">To (optional)</label><input className="input" id="reportTo" name="to" type="date" defaultValue={search.to} /></div>
                </div>
              ) : null}
              <PendingSubmitButton variant="secondary" pendingLabel="Loading report…"><Search size={17} /> Show report</PendingSubmitButton>
            </>
          ) : (
            <div className="empty-state"><div><span className="empty-state-icon"><Inbox size={26} /></span><h3>Nothing to report yet</h3><p>{tab === "register" ? "Close an attendance session with a subject and it will appear here." : "Classes appear here once any teacher closes a session for them."}</p></div></div>
          )}
        </Form>
      </section>

      {register ? (
        <section className="surface">
          <div className="surface-header"><h2>{register.subject} · {register.sessions.length} {register.sessions.length === 1 ? "class" : "classes"}</h2></div>
          {register.rows.length ? (
            <AttendanceTable firstColumn="Student" minimum={minimum} rows={register.rows.map((row) => ({ key: row.student.id, label: row.student.name, detail: row.student.rollNumber, present: row.totals.present, total: row.totals.total, percentage: row.percentage }))} />
          ) : <p className="surface-body record-note">No students were on the roster for these classes.</p>}
          <div className="surface-body page-actions">
            {register.rows.length ? <ExcelDownloadButton href={`${downloadPath}?${query}&format=xlsx`}>Excel register</ExcelDownloadButton> : null}
          </div>
        </section>
      ) : null}

      {lowAttendance ? <LowAttendanceView label={lowAttendance.label} minimum={lowAttendance.minimum} students={lowAttendance.students} rows={lowAttendance.rows} downloadHref={`${downloadPath}?${query}&format=xlsx`} /> : null}

      {classReport ? (
        <section className="surface">
          <div className="surface-header"><h2>{classReport.label}</h2></div>
          {classReport.rows.length ? (
            <div className="data-table-wrap">
              <table className="data-table attendance-table">
                <thead>
                  <tr><th scope="col">Student</th>{classReport.subjects.map((subject) => <th scope="col" key={subject.key} title={subject.teachers.join(", ")}>{subject.code || subject.name} · {subject.sessionType === "LAB" ? "Lab" : "Lec"}</th>)}<th scope="col">Overall</th></tr>
                </thead>
                <tbody>
                  {classReport.rows.map((row) => (
                    <tr key={row.student.id}>
                      <th scope="row"><span className="attendance-table-label">{row.student.name}</span><span className="attendance-table-detail">{row.student.rollNumber}</span></th>
                      {row.subjects.map((totals, index) => <td key={classReport.subjects[index].key}>{totals.total ? `${totals.present}/${totals.total}` : "–"}</td>)}
                      <td><span className={cn("attendance-rate", row.percentage !== null && row.percentage < minimum && "low")}>{percentageText(row.percentage)}</span> <span className="attendance-table-detail">{row.overall.present}/{row.overall.total}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className="surface-body record-note">No students were on the roster of these sessions, so there is nothing to download yet. Students appear once they have joined the class before a session is taken.</p>}
          <div className="surface-body form-grid">
            <p className="record-note">Subjects: {classReport.subjects.map((subject) => `${subjectColumnLabel(subject)}${labsHeldText(subject.heldByGroup)} — ${subject.teachers.join(", ")}`).join(" · ")}. Each student&rsquo;s lab total counts only the labs held for their own lab group.</p>
            {classReport.rows.length ? <div className="page-actions"><ExcelDownloadButton href={`${downloadPath}?${query}&format=xlsx`}>Excel report</ExcelDownloadButton></div> : null}
          </div>
        </section>
      ) : null}
    </ProductShell>
  );
}
