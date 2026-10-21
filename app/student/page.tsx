import {
  AlertTriangle,
  CalendarCheck,
  CheckCircle2,
  Inbox,
  ScanLine,
  TrendingUp,
} from "lucide-react";
import { ProductShell } from "@/components/product-shell";
import { ButtonLink } from "@/components/ui/button";
import { MetricCard } from "@/components/ui/metric-card";
import { ProgressBar } from "@/components/ui/progress-bar";
import { StatusChip } from "@/components/ui/status-chip";
import { requireRole } from "@/lib/auth/session";
import {
  getStudentAttendance,
  getUserContext,
  shellUser,
} from "@/lib/data/live";
import { attendancePercentage } from "@/lib/domain/attendance";

export default async function StudentDashboard() {
  const user = await requireRole("student");
  const [context, attendance] = await Promise.all([
    getUserContext(user),
    getStudentAttendance(user),
  ]);

  return (
    <ProductShell
      role="student"
      context={context.context}
      user={shellUser(user, context.detail)}
    >
      <div className="page-heading">
        <div>
          <span className="eyebrow">Your live record</span>
          <h1>
            Hi {user.name.split(" ")[0]},<br />
            {attendance.overall === null
              ? "your record is ready."
              : `you’re at ${attendance.overall.toFixed(1)}%.`}
          </h1>
          <p>
            {attendance.rows.length === 0
              ? "No attendance has been recorded yet. Your first verified check-in will appear here."
              : "These totals are calculated from your stored attendance records."}
          </p>
        </div>
        <div className="page-actions">
          <ButtonLink href="/student/check-in" size="large">
            <ScanLine size={19} /> Mark attendance
          </ButtonLink>
        </div>
      </div>
      <section className="metric-grid" aria-label="Attendance summary">
        <MetricCard
          label="Overall attendance"
          value={
            attendance.overall === null
              ? "—"
              : `${attendance.overall.toFixed(1)}%`
          }
          detail="Resolved classes"
          accent="indigo"
          icon={TrendingUp}
        />
        <MetricCard
          label="Present"
          value={String(attendance.present)}
          detail="Verified or teacher-approved"
          accent="mint"
          icon={CheckCircle2}
        />
        <MetricCard
          label="Absent"
          value={String(attendance.absent)}
          detail="Closed session records"
          accent="berry"
          icon={CalendarCheck}
        />
        <MetricCard
          label="Needs review"
          value={String(attendance.unverified)}
          detail="Waiting for a teacher decision"
          accent="sun"
          icon={AlertTriangle}
        />
      </section>
      {attendance.rows.length === 0 ? (
        <section className="surface empty-state">
          <div>
            <span className="empty-state-icon">
              <Inbox size={26} />
            </span>
            <h3>No attendance records yet</h3>
            <p>
              Ask your teacher to start a session, then enter the displayed
              six-digit code.
            </p>
            <ButtonLink href="/student/check-in">
              Check in to a class
            </ButtonLink>
          </div>
        </section>
      ) : (
        <div className="dashboard-grid">
          <section className="surface">
            <div className="surface-header">
              <h2>Class attendance</h2>
              <ButtonLink href="/student/history" variant="ghost">
                View all
              </ButtonLink>
            </div>
            <div className="surface-body subject-grid">
              {attendance.classes.map((classAttendance, index) => {
                const percent =
                  attendancePercentage({
                    present: classAttendance.present,
                    absent: classAttendance.absent,
                  }) ?? 0;
                const accents = ["berry", "indigo", "mint", "sun"] as const;
                return (
                  <article className="subject-card" key={classAttendance.id}>
                    <div className="subject-meta">
                      <span
                        className={`subject-dot ${accents[index % accents.length]}`}
                      />
                      <div>
                        <h3>{classAttendance.name}</h3>
                        <p>
                          {[classAttendance.code, classAttendance.detail]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      </div>
                    </div>
                    <ProgressBar
                      value={percent}
                      label={`${percent.toFixed(0)}% attendance`}
                    />
                  </article>
                );
              })}
            </div>
          </section>
          <section className="surface">
            <div className="surface-header">
              <h2>Recent classes</h2>
            </div>
            <div className="surface-body record-list">
              {attendance.rows.slice(0, 6).map((record) => (
                <div className="record-row" key={record.id}>
                  <div>
                    <div className="record-title">{record.className}</div>
                    <div className="record-subtitle">
                      {[
                        record.programName,
                        record.termName,
                        record.date,
                        record.time,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </div>
                  </div>
                  <span />
                  <StatusChip compact status={record.status} />
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </ProductShell>
  );
}
