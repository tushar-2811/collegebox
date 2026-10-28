import {
  AlertTriangle,
  CalendarCheck,
  CalendarCheck2,
  CheckCircle2,
  Inbox,
  ScanLine,
  Send,
  TrendingUp,
} from "lucide-react";
import { AttendanceTable } from "@/components/attendance-table";
import { ExcelDownloadButton } from "@/components/excel-download-button";
import { ProductShell } from "@/components/product-shell";
import { ButtonLink } from "@/components/ui/button";
import { MetricCard } from "@/components/ui/metric-card";
import { StatusChip } from "@/components/ui/status-chip";
import { requireRole } from "@/lib/auth/session";
import {
  getStudentAttendance,
  getUserContext,
  shellUser,
} from "@/lib/data/live";
import { getStudentSemesterReport, getStudentSemesters } from "@/lib/data/student-report";
import { getStudentRequestUpdates } from "@/lib/data/student-calendar";
import { percentageText } from "@/lib/domain/reports";
import { attendanceBuffer, bufferText, type AttendanceBuffer } from "@/lib/domain/attendance-buffer";
import { sessionTypeLabel } from "@/lib/domain/lab-groups";
import { SemesterPicker } from "./semester-picker";
import { DateFilter } from "@/components/date-filter";
import { SubjectFilter } from "@/components/subject-filter";
import { dayRangeLabel, isFiltered, parseDayRange, today } from "@/lib/domain/date-range";

export default async function StudentDashboard({ searchParams }: { searchParams: Promise<{ term?: string | string[]; from?: string; to?: string; subject?: string }> }) {
  const user = await requireRole("student");
  const params = await searchParams;
  const rawTerm = params.term;
  const range = parseDayRange(params.from, params.to);
  const subjectId = typeof params.subject === "string" ? params.subject : null;
  const requestedTerm = typeof rawTerm === "string" ? rawTerm : null;
  const [context, attendance, semesters, requests] = await Promise.all([
    getUserContext(user),
    getStudentAttendance(user, 1, range, subjectId),
    getStudentSemesters(user),
    getStudentRequestUpdates(user),
  ]);
  // Only the student's own semesters can be chosen; anything else falls back to the current semester.
  const report = (requestedTerm && semesters.some((semester) => semester.id === requestedTerm) ? await getStudentSemesterReport(user, requestedTerm) : null) ?? await getStudentSemesterReport(user);
  const overall = report?.overall;
  const subject = attendance.subjects.find((option) => option.id === subjectId) ?? null;
  const filtered = isFiltered(range) || Boolean(subjectId);
  const listQuery = new URLSearchParams({ ...(range.from ? { from: range.from } : {}), ...(range.to ? { to: range.to } : {}), ...(subjectId ? { subject: subjectId } : {}) }).toString();
  // "How many can I miss" only makes sense for the semester still running.
  const minimum = report?.college.minimumPercent ?? 75;
  const live = Boolean(report?.semester.current);
  const noteFor = (present: number, total: number) => {
    const buffer = live ? attendanceBuffer(present, total, minimum) : null;
    const text = bufferText(buffer, minimum);
    return buffer && text ? { text, tone: bufferTone(buffer) } : undefined;
  };
  const shortages = live && report ? report.subjects.filter((row) => row.percentage !== null && row.percentage < minimum) : [];
  const downloadBase = report ? `/api/v1/reports/student-semester?termId=${report.semester.id}` : null;

  return (
    <ProductShell
      role="student"
      context={context.context}
      user={shellUser(user, context.detail)}
    >
      <div className="page-heading">
        <div>
          <span className="eyebrow">{report ? report.semester.name : "Your record"}</span>
          <h1>
            Hi {user.name.split(" ")[0]},<br />
            {!overall || overall.percentage === null
              ? "your record is ready."
              : `you’re at ${percentageText(overall.percentage)}.`}
          </h1>
          <p>Attendance for one semester at a time. Choose a previous semester to see its record.</p>
        </div>
        <div className="page-actions">
          <ButtonLink href="/student/check-in" size="large">
            <ScanLine size={19} /> Mark attendance
          </ButtonLink>
          <ButtonLink href="/student/regularize" variant="secondary" size="large">
            <CalendarCheck2 size={19} /> Regularize attendance
          </ButtonLink>
        </div>
      </div>
      {shortages.length ? (
        <div className="info-panel danger shortage-banner" role="status">
          <AlertTriangle size={20} aria-hidden />
          <div>
            <h3>{shortages.length} {shortages.length === 1 ? "subject is" : "subjects are"} below {minimum}%</h3>
            <p>{shortages.map((row) => `${row.subject} · ${sessionTypeLabel(row.sessionType)} (${percentageText(row.percentage)})`).join(", ")}. Attend the next classes to recover; the table below shows how many you need.</p>
          </div>
        </div>
      ) : null}
      {requests.updates.length || requests.waiting ? (
        <section className="surface request-updates" aria-label="Regularization requests">
          <div className="surface-header"><h2><Send size={17} aria-hidden /> Your requests</h2><ButtonLink href="/student/history" variant="ghost">History</ButtonLink></div>
          <ul>
            {requests.waiting ? <li><span className="status-chip info">Waiting</span> {requests.waiting} {requests.waiting === 1 ? "class is" : "classes are"} waiting for a teacher&apos;s decision.</li> : null}
            {requests.updates.map((update) => (
              <li key={update.key}>
                <span className={`status-chip ${update.declined && !update.approved ? "danger" : update.declined ? "warning" : "success"}`}>{update.declined && !update.approved ? "Declined" : update.declined ? "Partly approved" : "Approved"}</span>{" "}
                <strong>{update.subject} · {sessionTypeLabel(update.sessionType)}</strong>: {[update.approved ? `${update.approved} approved` : null, update.declined ? `${update.declined} declined` : null].filter(Boolean).join(", ")} · {relativeDays(update.decidedAt)}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <section className="metric-grid" aria-label="Semester attendance summary">
        <MetricCard label="Attendance" value={percentageText(overall?.percentage ?? null)} detail="Present ÷ classes held" accent="indigo" icon={TrendingUp} />
        <MetricCard label="Present" value={String(overall?.present ?? 0)} detail="Verified or teacher-approved" accent="mint" icon={CheckCircle2} />
        <MetricCard label="Classes held" value={String(overall?.total ?? 0)} detail="While you were enrolled" accent="berry" icon={CalendarCheck} />
        <MetricCard label="Awaiting review" value={String(overall?.pendingReview ?? 0)} detail="Counted absent until approved" accent="sun" icon={AlertTriangle} />
      </section>
      <div className="dashboard-grid">
        <section className="surface">
          <div className="surface-header semester-report-header">
            <h2>Subject-wise attendance</h2>
            {semesters.length && report ? <SemesterPicker semesters={semesters} selectedId={report.semester.id} /> : null}
          </div>
          {!report || report.subjects.length === 0 ? (
            <div className="empty-state">
              <div>
                <span className="empty-state-icon"><Inbox size={26} /></span>
                <h3>No classes recorded{report ? ` in ${report.semester.name}` : ""} yet</h3>
                <p>Subjects appear here once your teachers close attendance sessions for your class.</p>
              </div>
            </div>
          ) : (
            <>
              <AttendanceTable
                firstColumn="Subject"
                actionColumn="Regularize"
                rows={report.subjects.map((subject) => {
                  const label = `${subject.subject} · ${sessionTypeLabel(subject.sessionType)}`;
                  return {
                    key: subject.key, label, present: subject.present, total: subject.total, percentage: subject.percentage, note: noteFor(subject.present, subject.total),
                    detail: [subject.code, subject.pendingRequests ? `${subject.pendingRequests} awaiting teacher` : null].filter(Boolean).join(" · ") || undefined,
                    action: subject.requestable.length ? <ButtonLink href={`/student/regularize?${new URLSearchParams({ subject: `${subject.subject}|${subject.sessionType}` })}`} variant="secondary"><Send size={15} /> Regularize ({subject.requestable.length})</ButtonLink> : undefined,
                  };
                })}
                overall={{ key: "overall", label: "Overall", present: report.overall.present, total: report.overall.total, percentage: report.overall.percentage, note: noteFor(report.overall.present, report.overall.total) }}
                minimum={minimum}
              />
              <div className="surface-body semester-report-footer">
                {report.overall.pendingReview ? <p className="record-note">Includes {report.overall.pendingReview} {report.overall.pendingReview === 1 ? "class" : "classes"} awaiting teacher review, counted as absent until approved.</p> : null}
                <div className="page-actions">
                  <ExcelDownloadButton href={`${downloadBase}&format=xlsx`}>Download Excel</ExcelDownloadButton>
                </div>
              </div>
            </>
          )}
        </section>
        <section className="surface">
          <div className="surface-header">
            <h2>Recent classes{subject ? ` · ${subject.name}` : ""}{isFiltered(range) ? ` · ${dayRangeLabel(range)}` : ""}</h2>
            <ButtonLink href={`/student/history${listQuery ? `?${listQuery}` : ""}`} variant="ghost">View all</ButtonLink>
          </div>
          {attendance.total > 0 ? <div className="list-filter">{attendance.subjects.length > 1 ? <SubjectFilter subjects={attendance.subjects} value={subjectId} /> : null}<DateFilter range={range} today={today(attendance.timezone)} label="Filter recent classes by date" /></div> : null}
          <div className="surface-body record-list">
            {attendance.rows.length === 0 ? <p className="record-note">{filtered ? "No classes match these filters. Choose another subject or other dates." : "Ask your teacher to start a session, then enter the six-digit code."}</p> : attendance.rows.slice(0, 6).map((record) => (
              <div className="record-row" key={record.id}>
                <div>
                  <div className="record-title">{record.subjectName ?? record.className}</div>
                  <div className="record-subtitle">{[record.subjectName ? record.className : null, record.termName, record.date].filter(Boolean).join(" · ")}</div>
                </div>
                <span />
                <StatusChip compact status={record.status} />
              </div>
            ))}
          </div>
        </section>
      </div>
    </ProductShell>
  );
}

function bufferTone(buffer: AttendanceBuffer): "ok" | "warning" | "danger" {
  if (buffer.kind !== "above") return "danger";
  return buffer.canMiss <= 1 ? "warning" : "ok";
}

function relativeDays(date: Date) {
  const days = Math.floor((Date.now() - date.getTime()) / 86_400_000);
  return days <= 0 ? "today" : days === 1 ? "yesterday" : `${days} days ago`;
}
