import { CalendarPlus, FileCog, Settings2, ShieldCheck, TrendingUp, UserMinus, Users } from "lucide-react";
import { MetricCard } from "@/components/ui/metric-card";
import type { WaitlistOverview } from "@/lib/data/credit-waitlist-metrics";
import type { CreditWaitlistConfig } from "@/lib/student-money/config";
import type { ConfigSource } from "@/lib/student-money/load";
import { OperatorFrame, ago, pct } from "../operator-frame";

const PLACES = { home: "Home", profile: "Profile" } as const;
const shortDay = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });

export function WaitlistView({ email, overview, config, source, now }: { email: string; overview: WaitlistOverview; config: CreditWaitlistConfig; source: ConfigSource; now: number }) {
  const { totals, colleges, days, recent, versions } = overview;
  const rules = config.rules;
  const peak = Math.max(1, ...days.map((day) => day.joins));
  const last30 = days.reduce((total, day) => total + day.joins, 0);
  const weekChange = totals.joinedThisWeek - totals.joinedPreviousWeek;
  const audience = [rules.minAge ? `${rules.minAge}+ only` : "All ages", `${rules.rolloutPercent}% of students`, rules.showOn.map((place) => PLACES[place]).join(" and ") || "Shown nowhere", rules.onlyInstitutions.length ? `${rules.onlyInstitutions.length} colleges only` : null, rules.hideForInstitutions.length ? `hidden at ${rules.hideForInstitutions.length} ${rules.hideForInstitutions.length === 1 ? "college" : "colleges"}` : null].filter(Boolean).join(" · ");

  return (
    <OperatorFrame email={email} current="waitlist">
      <div className="page-heading">
        <div>
          <span className="eyebrow">CollegeBox operator</span>
          <h1>Credit waitlist</h1>
          <p>Students who asked to hear about a first credit line on UPI. Interest only: no application, no checks.</p>
        </div>
      </div>

      <section className="pilot-health" aria-label="Waitlist setup">
        <div className={config.enabled ? "pilot-health-item good" : "pilot-health-item warn"}><Settings2 size={18} aria-hidden /><span><strong>{config.enabled ? "Card is on" : "Card is off"}</strong> · {audience}</span></div>
        <div className={source.problem ? "pilot-health-item bad" : source.from === "hosted" ? "pilot-health-item good" : "pilot-health-item warn"}><FileCog size={18} aria-hidden /><span>{source.problem ? <><strong>Hosted config failing</strong> · {source.problem}. Using the bundled copy.</> : source.from === "hosted" ? <><strong>Hosted config in use</strong> · checked every 5 minutes</> : <><strong>Bundled config in use</strong> · set STUDENT_MONEY_CONFIG_URL to edit without a deploy</>}</span></div>
        <div className="pilot-health-item good"><ShieldCheck size={18} aria-hidden /><span><strong>Consent {config.consentVersion}</strong> · saved with every sign-up</span></div>
      </section>

      <section className="metric-grid">
        <MetricCard label="On the waitlist" value={String(totals.joined)} detail={`${totals.left} left the waitlist`} accent="indigo" icon={Users} />
        <MetricCard label="Join rate" value={pct(totals.joined, totals.eligible)} detail={`of ${totals.eligible} students who can see the card`} accent="mint" icon={TrendingUp} />
        <MetricCard label="Joined this week" value={String(totals.joinedThisWeek)} detail={`${weekChange >= 0 ? "+" : ""}${weekChange} vs the week before (${totals.joinedPreviousWeek})`} accent="sun" icon={CalendarPlus} />
        <MetricCard label="Can see the card" value={pct(totals.eligible, totals.students)} detail={`${totals.eligible} of ${totals.students} students · ${totals.underAge} under ${rules.minAge || 18} · ${totals.noDateOfBirth} without a date of birth`} accent="berry" icon={UserMinus} />
      </section>

      <section className="surface">
        <div className="surface-header"><h2>Sign-ups per day</h2><span className="record-note">Last 30 days · India time · {last30} {last30 === 1 ? "sign-up" : "sign-ups"}</span></div>
        <div className="surface-body">
          <div className="waitlist-chart" role="img" aria-label={`Sign-ups per day for the last 30 days, ${last30} in total, at most ${peak === 1 && last30 === 0 ? 0 : peak} in one day.`}>
            <div className="waitlist-chart-axis" aria-hidden><span>{peak}</span><span>0</span></div>
            <div className="waitlist-chart-bars">
              {days.map((day) => (
                <div key={day.day} className="waitlist-chart-col" data-tip={`${shortDay(day.day)} · ${day.joins} ${day.joins === 1 ? "sign-up" : "sign-ups"}`}>
                  <span className={day.joins ? "bar" : "bar empty"} style={{ height: day.joins ? `${Math.max(4, (day.joins / peak) * 100)}%` : undefined }} />
                </div>
              ))}
            </div>
          </div>
          <div className="waitlist-chart-dates" aria-hidden><span>{shortDay(days[0].day)}</span><span>{shortDay(days[Math.floor(days.length / 2)].day)}</span><span>Today</span></div>
        </div>
      </section>

      <section className="surface">
        <div className="surface-header"><h2>Colleges</h2><span className="record-note">Join rate = joined ÷ students who can see the card</span></div>
        {colleges.length ? (
          <div className="data-table-wrap">
            <table className="data-table pilot-table">
              <thead><tr><th>College</th><th className="num">Students</th><th className="num">Can see card</th><th className="num">Joined</th><th className="num">Join rate</th><th className="num">This week</th><th className="num">Left</th><th>Last sign-up</th></tr></thead>
              <tbody>
                {colleges.map((college) => (
                  <tr key={college.id} className={college.joined ? undefined : "quiet"}>
                    <td>{college.name}</td>
                    <td className="num">{college.students}</td>
                    <td className="num">{college.eligible}</td>
                    <td className="num"><strong>{college.joined}</strong></td>
                    <td className="num">{pct(college.joined, college.eligible)}</td>
                    <td className="num">{college.joinedThisWeek ? `+${college.joinedThisWeek}` : "0"}</td>
                    <td className="num">{college.left}</td>
                    <td>{ago(college.lastJoinedAt, now)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="surface-body record-note">No approved colleges yet.</p>}
      </section>

      <section className="surface">
        <div className="surface-header"><h2>Latest sign-ups</h2><span className="record-note">The {recent.length ? Math.min(recent.length, 50) : 50} most recent · people who left aren&apos;t listed</span></div>
        {recent.length ? (
          <div className="data-table-wrap">
            <table className="data-table pilot-table">
              <thead><tr><th>Student</th><th>Roll number</th><th>College</th><th>Joined</th><th>Consent</th></tr></thead>
              <tbody>
                {recent.map((signUp) => (
                  <tr key={signUp.id}>
                    <td>{signUp.name}</td>
                    <td>{signUp.rollNumber}</td>
                    <td>{signUp.college}</td>
                    <td title={signUp.joinedAt.toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}>{ago(signUp.joinedAt, now)}</td>
                    <td><code>{signUp.consentVersion}</code>{signUp.consentVersion !== config.consentVersion ? <span className="pilot-sub">older wording</span> : null}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="surface-body record-note">No sign-ups yet.{config.rules.showOn.length ? ` Students see the banner on ${config.rules.showOn.map((place) => PLACES[place]).join(" and ")}.` : " The banner isn't shown anywhere yet (rules.showOn is empty)."}</p>}
      </section>

      {versions.length > 1 ? (
        <section className="surface">
          <div className="surface-header"><h2>By consent wording</h2><span className="record-note">Students currently on the waitlist, by the consent version they agreed to</span></div>
          <div className="surface-body record-list">
            {versions.map((version) => <div key={version.version} className="record-row"><div className="record-title"><code>{version.version}</code>{version.version === config.consentVersion ? " (current)" : ""}</div><span /><strong>{version.joined}</strong></div>)}
          </div>
        </section>
      ) : null}
    </OperatorFrame>
  );
}
