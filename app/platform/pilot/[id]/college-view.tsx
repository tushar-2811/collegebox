import Link from "next/link";
import { AlertTriangle, ArrowLeft, BellRing, Smartphone, Timer, UserCheck } from "lucide-react";
import { MetricCard } from "@/components/ui/metric-card";
import type { CollegePilotDetail, FunnelStep, RoleFunnel } from "@/lib/data/pilot-metrics";
import { OperatorFrame, PeriodChips, ago, pct, seconds } from "../../operator-frame";

// One college in the pilot: day by day, class by class (who has the app, who checks in) and teacher by teacher
// (who runs sessions, who has check-ins waiting).
export function CollegePilotView({ email, days, detail, now }: { email: string; days: number; detail: CollegePilotDetail; now: number }) {
  const { college } = detail;
  const peak = Math.max(1, ...detail.days.map((day) => day.checkIns));
  const label = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
  const idle = detail.teachers.filter((teacher) => !teacher.sessions).length;
  const stuck = [biggestDrop("Teachers", detail.teacherFunnel), biggestDrop("Students", detail.studentFunnel)].filter((item): item is NonNullable<typeof item> => item !== null);
  const { setup } = detail;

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

      {stuck.length ? (
        <section className="pilot-stuck" aria-label="Where it's stuck">
          <AlertTriangle size={20} aria-hidden />
          <div>
            <h2>Where it&apos;s stuck</h2>
            <ul>{stuck.map((item) => <li key={item.role}><strong>{item.role}: {item.from} → {item.to}.</strong> {item.missing} of {item.of} haven&apos;t {item.verb} ({item.rate} made it).{item.hint ? ` ${item.hint}.` : ""}</li>)}</ul>
          </div>
        </section>
      ) : null}

      <div className="pilot-funnels">
        <Funnel title="Teachers" funnel={detail.teacherFunnel} />
        <Funnel title="Students" funnel={detail.studentFunnel} />
      </div>

      <section className="surface">
        <div className="surface-header"><h2>Why things fail</h2><span className="record-note">Last {days} days · counted as they happen</span></div>
        {detail.problems.length ? (
          <div className="data-table-wrap">
            <table className="data-table pilot-table pilot-problems">
              <thead><tr><th>What happened</th><th>Why</th><th>Who</th><th className="num">Times</th></tr></thead>
              <tbody>
                {detail.problems.map((problem) => (
                  <tr key={`${problem.event}:${problem.reason}:${problem.role}`}>
                    <td>{problemNames[problem.event] ?? problem.event}</td>
                    <td>{problem.reason ? reasonNames[problem.reason] ?? problem.reason : "—"}</td>
                    <td>{problem.role ? roleNames[problem.role] ?? problem.role : "Unknown"}</td>
                    <td className="num">{problem.count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="surface-body record-note">Nothing has failed in the last {days} days, or tracking began after it did.</p>}
      </section>

      <section className="surface">
        <div className="surface-header"><h2>Setup and invitations</h2><span className="record-note">All time</span></div>
        <div className="pilot-setup">
          <dl className="pilot-facts">
            <div><dt>Admins</dt><dd>{setup.admins}</dd></div>
            <div><dt>Programs</dt><dd>{setup.programs}</dd></div>
            <div><dt>Batches</dt><dd>{setup.batches}</dd></div>
            <div><dt>Classes</dt><dd>{setup.classes}</dd></div>
            <div><dt>Subjects</dt><dd>{setup.subjects}</dd></div>
            <div><dt>Awaiting approval</dt><dd className={setup.pendingApproval ? "pilot-warn" : undefined}>{setup.pendingApproval}</dd></div>
            <div><dt>Deactivated or rejected</dt><dd>{setup.inactiveMembers}</dd></div>
            <div><dt>Invitation emails</dt><dd>{setup.emails.sent} sent{setup.emails.failed ? <span className="pilot-warn"> · {setup.emails.failed} failed</span> : null}{setup.emails.queued ? ` · ${setup.emails.queued} queued` : ""}</dd></div>
          </dl>
          <div className="data-table-wrap">
            <table className="data-table pilot-table">
              <thead><tr><th>Invitations</th><th className="num">Joined</th><th className="num">Link not used yet</th><th className="num">Expired unused</th><th className="num">Revoked</th></tr></thead>
              <tbody>
                {setup.invitations.map((row) => (
                  <tr key={row.role}>
                    <td>{row.role === "student" ? "Students" : row.role === "teacher" ? "Teachers" : "Admins"}</td>
                    <td className="num">{row.accepted}</td>
                    <td className={row.waiting ? "num pilot-warn" : "num"}>{row.waiting}</td>
                    <td className={row.expired ? "num pilot-warn" : "num"}>{row.expired}</td>
                    <td className="num">{row.revoked}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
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
              <thead><tr><th>Class</th><th className="num">Invited</th><th className="num">Joined</th><th className="num">On app</th><th className="num">Installed</th><th className="num">Notifications</th><th className="num">Checked in</th><th className="num">Sessions</th><th className="num">Attendance</th><th className="num">Check-ins</th><th className="num">Verified</th></tr></thead>
              <tbody>
                {detail.classes.map((item) => (
                  <tr key={item.key} className={item.sessions ? undefined : "quiet"}>
                    <td>{item.label}</td>
                    <td className="num">{item.invited}</td>
                    <td className={item.invited > item.students ? "num pilot-warn" : "num"}>{item.students}</td>
                    <td className="num">{pct(item.onApp, item.students)}</td>
                    <td className="num">{pct(item.installed, item.students)}</td>
                    <td className="num">{pct(item.notificationsOn, item.students)}</td>
                    <td className="num">{pct(item.checkedInStudents, item.students)}</td>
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
              <thead><tr><th>Teacher</th><th>Device</th><th>App</th><th>Last seen</th><th className="num">Sessions</th><th className="num">All time</th><th className="num">Manual</th><th>Last session</th><th className="num">Check-ins waiting</th></tr></thead>
              <tbody>
                {detail.teachers.map((teacher) => (
                  <tr key={teacher.id} className={teacher.sessions ? undefined : "quiet"}>
                    <td>{teacher.name}</td>
                    <td>{teacher.device ? deviceName[teacher.device] : <span className="pilot-warn">Never opened</span>}</td>
                    <td>{teacher.device ? (teacher.installed ? "Installed" : "Browser") : "—"}</td>
                    <td>{teacher.lastSeenAt ? ago(teacher.lastSeenAt, now) : "—"}</td>
                    <td className="num">{teacher.sessions}</td>
                    <td className="num">{teacher.totalSessions}</td>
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

const deviceName = { android: "Android", ios: "iPhone", desktop: "Computer", other: "Other" } as const;

// How far down a step is from the one it's measured against.
const rate = (step: FunnelStep) => (step.of ? Math.min(1, step.count / step.of) : null);
const verbs: Record<string, string> = { opened: "opened the link", joined: "signed in", details: "finished their details", used: "opened the app", location: "allowed location", installed: "installed it", notifications: "turned notifications on", attendance: "taken part in attendance", active: "used it recently" };

// What each counted problem means, in plain words.
const problemNames: Record<string, string> = { check_in_failed: "Check-in failed", sign_in_failed: "Sign-in failed", invite_unusable: "Invitation link didn't work", location_denied: "Refused location", notifications_denied: "Refused notifications", setup_skipped: "Skipped the setup screen", install_dismissed: "Dismissed the install prompt" };
const reasonNames: Record<string, string> = {
  code_wrong_or_closed: "Wrong code, or class already closed", code_wrong: "Wrong code", class_closed: "Class had closed", manual_session: "Teacher was marking manually", code_required: "Teacher required the code", not_on_roster: "Not on this class's roster", already_recorded: "Already marked", closed_while_checking_in: "Class closed mid-check-in",
  location_blocked: "Location blocked on the phone", fake_location_too_precise: "Location looked faked (too precise)", fake_location_frozen: "Location looked faked (never moved)", fake_location_jump: "Location looked faked (jumped)", fake_location_impossible_travel: "Location looked faked (impossible travel)", location_weak: "No location reading in time", offline_class_closed: "Phone was offline until class closed",
  not_invited: "Account not invited", wrong_google_account: "Used a different Google account", invite_expired_or_used: "Invitation expired or used", invite_not_usable: "Invitation couldn't be used", google_not_verified: "Google sign-in couldn't be verified", stale_sign_in: "Sign-in took too long", unverified_google_account: "Unverified Google account",
  expired: "Expired (links last 7 days)", already_used: "Already used", revoked: "Revoked", unknown_link: "Broken or mistyped link",
};
const roleNames: Record<string, string> = { student: "Students", teacher: "Teachers", admin: "Admins" };

// The step where the most people are lost (at least two people missing), for the "Where it's stuck" summary.
function biggestDrop(role: string, funnel: RoleFunnel) {
  let worst: FunnelStep | null = null;
  for (const step of funnel.steps) {
    if (!step.of || step.key === "active" || step.of - step.count < 2) continue;
    if (!worst || rate(step)! < rate(worst)!) worst = step;
  }
  if (!worst) return null;
  const step: FunnelStep = worst;
  // A low join rate is usually explained by the invitations themselves (unused or expired links).
  const hint = step.key === "opened" || step.key === "joined" ? funnel.steps[0].hint : step.hint;
  return { role, from: step.base ?? "", to: step.label, missing: step.of! - step.count, of: step.of!, rate: pct(step.count, step.of!), verb: verbs[step.key] ?? "made it", hint };
}

// One role's journey: each step's count, a bar against the first step, and the share of the step it follows.
function Funnel({ title, funnel }: { title: string; funnel: RoleFunnel }) {
  const top = Math.max(1, ...funnel.steps.map((step) => step.count));
  const { devices } = funnel;
  return (
    <section className="surface pilot-funnel">
      <div className="surface-header"><h2>{title}</h2><span className="record-note">{devices.android} Android · {devices.ios} iPhone · {devices.desktop} computer</span></div>
      <ol>
        {funnel.steps.map((step) => {
          const share = rate(step);
          return (
            <li key={step.key} className={share !== null && share < 0.6 ? "low" : undefined}>
              <span className="pilot-funnel-label">{step.label}</span>
              <span className="pilot-funnel-bar" aria-hidden><span style={{ width: `${(step.count / top) * 100}%` }} /></span>
              <strong className="pilot-funnel-count">{step.count}</strong>
              {/* Capped: people who joined before a step was recorded can outnumber the step before it. */}
              <span className="pilot-funnel-share">{share === null ? "" : `${Math.round(share * 100)}%`}</span>
              {step.hint ? <span className="pilot-funnel-hint">{step.hint}</span> : null}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
