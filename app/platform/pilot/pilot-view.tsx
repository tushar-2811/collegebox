import Link from "next/link";
import { AlertTriangle, BellRing, Clock3, Smartphone, Timer, UserCheck } from "lucide-react";
import { MetricCard } from "@/components/ui/metric-card";
import type { CollegePilotRow, PilotHealth } from "@/lib/data/pilot-metrics";
import { OperatorFrame, PeriodChips, ago, pct, seconds } from "../operator-frame";

// Every college in the pilot side by side, and whether the service itself is healthy.
export function PilotOverviewView({ email, days, colleges, health, alerts, now }: { email: string; days: number; colleges: CollegePilotRow[]; health: PilotHealth; alerts: boolean; now: number }) {
  const sum = (key: "students" | "studentsOnApp" | "installed" | "notificationsOn" | "sessions" | "checkIns" | "verified" | "waitingReview" | "activeTeachers" | "teachers") => colleges.reduce((total, college) => total + college[key], 0);
  const live = colleges.filter((college) => college.sessions > 0).length;
  const medians = colleges.filter((college) => college.medianCheckInSeconds != null).map((college) => college.medianCheckInSeconds!);
  const typicalCheckIn = medians.length ? medians.sort((a, b) => a - b)[Math.floor(medians.length / 2)] : null;

  return (
    <OperatorFrame email={email} current="pilot">
      <div className="page-heading">
        <div>
          <span className="eyebrow">CollegeBox operator</span>
          <h1>Pilot dashboard</h1>
          <p>{live} of {colleges.length} {colleges.length === 1 ? "college" : "colleges"} took attendance in the last {days} days.</p>
        </div>
        <PeriodChips days={days} href={(option) => `/platform/pilot?days=${option}`} />
      </div>

      <section className="pilot-health" aria-label="Service health">
        <a className={health.errorsToday ? "pilot-health-item bad" : "pilot-health-item good"} href="#errors"><AlertTriangle size={18} aria-hidden /><span><strong>{health.errorsToday ? `${health.errorsToday} ${health.errorsToday === 1 ? "error" : "errors"}` : "No errors"}</strong> in the last 24 hours</span></a>
        <div className={health.overdueSessions ? "pilot-health-item bad" : "pilot-health-item good"}><Clock3 size={18} aria-hidden /><span><strong>{health.overdueSessions ? "Scheduler behind" : "Scheduler running"}</strong>{health.overdueSessions ? ` · ${health.overdueSessions} sessions not closed on time` : " · sessions close on time"}</span></div>
        <div className={alerts ? "pilot-health-item good" : "pilot-health-item warn"}><BellRing size={18} aria-hidden /><span><strong>{alerts ? "Error alerts on" : "Error alerts off"}</strong>{alerts ? " · sent to your chat" : " · set ALERT_WEBHOOK_URL"}</span></div>
      </section>

      {health.uninvitedSignIns ? <p className="record-note pilot-note">{health.uninvitedSignIns} sign-in {health.uninvitedSignIns === 1 ? "attempt" : "attempts"} in the last 7 days came from Google accounts no college invited. Usually a student signing in with a different account from the invited one.</p> : null}

      <section className="metric-grid">
        <MetricCard label="Students on the app" value={pct(sum("studentsOnApp"), sum("students"))} detail={`${sum("studentsOnApp")} of ${sum("students")} · ${pct(sum("installed"), sum("studentsOnApp"))} installed it`} accent="indigo" icon={Smartphone} />
        <MetricCard label="Notifications on" value={pct(sum("notificationsOn"), sum("students"))} detail={`${sum("notificationsOn")} students can be told when class starts`} accent="sun" icon={BellRing} />
        <MetricCard label="Check-ins verified" value={pct(sum("verified"), sum("checkIns"))} detail={`${sum("checkIns")} check-ins · ${sum("waitingReview")} waiting for teachers`} accent="mint" icon={UserCheck} />
        <MetricCard label="Typical check-in" value={seconds(typicalCheckIn)} detail={`after attendance opens · ${sum("sessions")} ${sum("sessions") === 1 ? "session" : "sessions"} by ${sum("activeTeachers")} of ${sum("teachers")} teachers`} accent="berry" icon={Timer} />
      </section>

      <section className="surface">
        <div className="surface-header"><h2>Colleges</h2><span className="record-note">Last {days} days · open a college for classes and teachers</span></div>
        {colleges.length ? (
          <div className="data-table-wrap">
            <table className="data-table pilot-table">
              <thead>
                <tr><th>College</th><th className="num">Students</th><th className="num">On app</th><th className="num">Installed</th><th className="num">Notifications</th><th className="num">Teachers active</th><th className="num">Sessions</th><th className="num">Check-ins</th><th className="num">Verified</th><th className="num">Waiting review</th><th className="num">Median check-in</th><th>Last session</th><th className="num">Errors</th></tr>
              </thead>
              <tbody>
                {colleges.map((college) => (
                  <tr key={college.id} className={college.sessions ? undefined : "quiet"}>
                    <td><Link className="pilot-college" href={`/platform/pilot/${college.id}?days=${days}`}>{college.name}</Link></td>
                    <td className="num">{college.students}</td>
                    <td className="num">{pct(college.studentsOnApp, college.students)}</td>
                    <td className="num">{pct(college.installed, college.studentsOnApp)}</td>
                    <td className="num">{pct(college.notificationsOn, college.students)}</td>
                    <td className="num">{college.activeTeachers} / {college.teachers}</td>
                    <td className="num">{college.sessions}{college.manualSessions ? <span className="pilot-sub"> {college.manualSessions} manual</span> : null}{college.deletedSessions ? <span className="pilot-sub"> {college.deletedSessions} deleted</span> : null}</td>
                    <td className="num">{college.checkIns}</td>
                    <td className="num">{pct(college.verified, college.checkIns)}</td>
                    <td className={college.waitingReview ? "num pilot-warn" : "num"}>{college.waitingReview}</td>
                    <td className="num">{seconds(college.medianCheckInSeconds)}</td>
                    <td>{ago(college.lastSessionAt, now)}</td>
                    <td className={college.errors ? "num pilot-warn" : "num"}>{college.errors}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="surface-body record-note">No approved colleges yet.</p>}
      </section>

      <section className="surface" id="errors">
        <div className="surface-header"><h2>Recent errors</h2><span className="record-note">Last 7 days · grouped by page and message</span></div>
        {health.errors.length ? (
          <div className="data-table-wrap">
            <table className="data-table pilot-table pilot-errors">
              <thead><tr><th>Last seen</th><th>Where</th><th>Error</th><th className="num">Times</th><th>College</th></tr></thead>
              <tbody>
                {health.errors.map((error) => (
                  <tr key={error.id}>
                    <td>{ago(error.lastAt, now)}</td>
                    <td><span className="pilot-source">{error.source}</span> <code>{error.route}</code></td>
                    <td className="pilot-message">{error.message}</td>
                    <td className="num">{error.count}</td>
                    <td>{error.college ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="surface-body record-note">No errors recorded in the last 7 days.</p>}
      </section>
    </OperatorFrame>
  );
}
