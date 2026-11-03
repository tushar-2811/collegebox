import Link from "next/link";
import { ArrowLeft, BellRing, Smartphone, Timer, UserCheck } from "lucide-react";
import { MetricCard } from "@/components/ui/metric-card";
import type { CollegePilotDetail } from "@/lib/data/pilot-metrics";
import { OperatorFrame, PeriodChips, ago, pct, seconds } from "../../operator-frame";

// One college in the pilot: day by day, class by class (who has the app, who checks in) and teacher by teacher
// (who runs sessions, who has check-ins waiting).
export function CollegePilotView({ email, days, detail, now }: { email: string; days: number; detail: CollegePilotDetail; now: number }) {
  const { college } = detail;
  const peak = Math.max(1, ...detail.days.map((day) => day.checkIns));
  const label = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
  const idle = detail.teachers.filter((teacher) => !teacher.sessions).length;

  return (
    <OperatorFrame email={email} current="pilot">
      <Link className="back-link" href={`/platform/pilot?days=${days}`}><ArrowLeft size={16} aria-hidden /> All colleges</Link>
      <div className="page-heading">
        <div>
          <span className="eyebrow">College pilot</span>
          <h1>{college.name}</h1>
          <p>{college.sessions} {college.sessions === 1 ? "session" : "sessions"} by {college.activeTeachers} of {college.teachers} teachers in the last {days} days{college.deletedSessions ? ` · ${college.deletedSessions} deleted as mistakes` : ""}{college.errors ? ` · ${college.errors} browser errors` : ""}.</p>
        </div>
        <PeriodChips days={days} href={(option) => `/platform/pilot/${college.id}?days=${option}`} />
      </div>

      <section className="metric-grid">
        <MetricCard label="Students on the app" value={pct(college.studentsOnApp, college.students)} detail={`${college.studentsOnApp} of ${college.students} · ${college.activeStudents} opened it in the period`} accent="indigo" icon={Smartphone} />
        <MetricCard label="Installed · notifications" value={`${pct(college.installed, college.studentsOnApp)} · ${pct(college.notificationsOn, college.students)}`} detail={`${college.installed} installed it · ${college.notificationsOn} get notifications`} accent="sun" icon={BellRing} />
        <MetricCard label="Check-ins verified" value={pct(college.verified, college.checkIns)} detail={`${college.checkIns} check-ins · attendance ${pct(college.present, college.records)} · ${college.waitingReview} waiting review`} accent="mint" icon={UserCheck} />
        <MetricCard label="Median check-in" value={seconds(college.medianCheckInSeconds)} detail={`after attendance opens · ${college.manualSessions} manual sessions`} accent="berry" icon={Timer} />
      </section>

      <section className="surface">
        <div className="surface-header"><h2>Day by day</h2><span className="pilot-legend"><span className="swatch checkins" aria-hidden /> Check-ins{detail.days.length <= 31 ? " · number below: sessions that day" : ""}</span></div>
        <div className={detail.days.length > 31 ? "pilot-days dense" : detail.days.length > 14 ? "pilot-days weekly" : "pilot-days"} role="table" aria-label="Sessions and check-ins per day">
          {detail.days.map((day) => (
            <div key={day.day} className="pilot-day" role="row" title={`${label(day.day)}: ${day.sessions} sessions, ${day.checkIns} check-ins`}>
              <span className="pilot-bar" role="cell" aria-label={`${day.checkIns} check-ins`}><span style={{ height: `${(day.checkIns / peak) * 100}%` }} /></span>
              <span className="pilot-day-sessions" role="cell">{day.sessions || ""}</span>
              <span className="pilot-day-label" role="rowheader">{label(day.day)}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="surface">
        <div className="surface-header"><h2>Classes · {detail.classes.length}</h2><span className="record-note">Students from the roster; attendance from sessions in the period</span></div>
        {detail.classes.length ? (
          <div className="data-table-wrap">
            <table className="data-table pilot-table">
              <thead><tr><th>Class</th><th className="num">Students</th><th className="num">Installed</th><th className="num">Notifications</th><th className="num">Sessions</th><th className="num">Attendance</th><th className="num">Check-ins</th><th className="num">Verified</th></tr></thead>
              <tbody>
                {detail.classes.map((item) => (
                  <tr key={item.key} className={item.sessions ? undefined : "quiet"}>
                    <td>{item.label}</td>
                    <td className="num">{item.students}</td>
                    <td className="num">{pct(item.installed, item.students)}</td>
                    <td className="num">{pct(item.notificationsOn, item.students)}</td>
                    <td className="num">{item.sessions}</td>
                    <td className="num">{pct(item.present, item.records)}</td>
                    <td className="num">{item.checkIns}</td>
                    <td className="num">{pct(item.verified, item.checkIns)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="surface-body record-note">No classes with students yet.</p>}
      </section>

      <section className="surface">
        <div className="surface-header"><h2>Teachers · {detail.teachers.length}</h2><span className="record-note">{idle ? `${idle} haven't run a session in the period` : "Everyone ran a session in the period"}</span></div>
        {detail.teachers.length ? (
          <div className="data-table-wrap">
            <table className="data-table pilot-table">
              <thead><tr><th>Teacher</th><th className="num">Sessions</th><th className="num">Manual</th><th>Last session</th><th className="num">Check-ins waiting</th></tr></thead>
              <tbody>
                {detail.teachers.map((teacher) => (
                  <tr key={teacher.id} className={teacher.sessions ? undefined : "quiet"}>
                    <td>{teacher.name}</td>
                    <td className="num">{teacher.sessions}</td>
                    <td className="num">{teacher.manualSessions}</td>
                    <td>{teacher.sessions ? ago(teacher.lastSessionAt, now) : "None in the period"}</td>
                    <td className={teacher.waitingReview ? "num pilot-warn" : "num"}>{teacher.waitingReview}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="surface-body record-note">No teachers have joined yet.</p>}
      </section>
    </OperatorFrame>
  );
}
