import { attendanceBuffer, goalShortText, goalSummary, type GoalTone } from "@/lib/domain/attendance-buffer";
import { percentageText } from "@/lib/domain/reports";
import { cn } from "@/lib/utils";

// A ring that fills to the student's attendance, with a small tick where the college minimum sits. pathLength=100 lets
// the arc be drawn in percent, so the same component works at any size.
export function GoalRing({ percentage, minimum, tone, size = "large" }: { percentage: number | null; minimum: number; tone: GoalTone | "neutral"; size?: "large" | "small" }) {
  const value = Math.max(0, Math.min(100, percentage ?? 0));
  const angle = (minimum / 100) * 2 * Math.PI;
  // The SVG is turned a quarter left so the arc starts at 12 o'clock; angles here are before that turn.
  const tick = (radius: number) => [60 + radius * Math.cos(angle), 60 + radius * Math.sin(angle)];
  const [x1, y1] = tick(size === "large" ? 45 : 42);
  const [x2, y2] = tick(size === "large" ? 59 : 62);
  return (
    <span className={cn("goal-ring", size, tone)} aria-hidden="true">
      <svg viewBox="0 0 120 120">
        <circle className="goal-ring-track" cx="60" cy="60" r="52" pathLength={100} />
        {value > 0 ? <circle className="goal-ring-value" cx="60" cy="60" r="52" pathLength={100} style={{ strokeDasharray: `${value} 100` }} /> : null}
        <line className="goal-ring-tick" x1={x1} y1={y1} x2={x2} y2={y2} />
      </svg>
      {size === "large" ? <span className="goal-ring-label"><strong>{percentageText(percentage).replace(/\.0%$/, "%")}</strong><span>attendance</span></span> : null}
    </span>
  );
}

type GoalSubject = { key: string; subject: string; kind: string; present: number; total: number; percentage: number | null };

// The student home's headline: one ring for the semester, what it means against the minimum in plain words, and up to
// three subjects that need attention. Past semesters show the final figure only.
export function GoalCard({ overall, subjects, minimum, live }: { overall: { present: number; total: number; pendingReview: number; percentage: number | null }; subjects: GoalSubject[]; minimum: number; live: boolean }) {
  const summary = live ? goalSummary(attendanceBuffer(overall.present, overall.total, minimum), minimum) : null;
  const tone: GoalTone | "neutral" = summary?.tone ?? (overall.percentage === null ? "neutral" : overall.percentage >= minimum ? "ok" : "danger");
  const watch = live
    ? subjects
        .map((subject) => ({ ...subject, buffer: attendanceBuffer(subject.present, subject.total, minimum) }))
        .filter((subject) => subject.buffer && (subject.buffer.kind !== "above" || subject.buffer.canMiss <= 1))
        .sort((first, second) => (first.percentage ?? 0) - (second.percentage ?? 0))
        .slice(0, 3)
    : [];
  return (
    <section className="goal-card" aria-label="Attendance goal">
      <div className="goal-main">
        <GoalRing percentage={overall.percentage} minimum={minimum} tone={tone} />
        <div className="goal-copy">
          <span className="goal-eyebrow">Goal · {minimum}% minimum</span>
          {overall.total === 0 ? (
            <><p className="goal-headline">No classes yet</p><p className="goal-sub">Your ring fills as your teachers take attendance.</p></>
          ) : summary ? (
            <><p className="goal-headline">{summary.headline}</p><p className="goal-sub">{summary.sub}</p></>
          ) : (
            <><p className="goal-headline">{overall.percentage !== null && overall.percentage >= minimum ? "Semester complete" : `Finished below ${minimum}%`}</p><p className="goal-sub">Final attendance for this semester.</p></>
          )}
          {overall.total ? <p className="goal-meta">{overall.present} of {overall.total} classes present{overall.pendingReview ? ` · ${overall.pendingReview} awaiting review` : ""}</p> : null}
        </div>
      </div>
      {watch.length ? (
        <div className="goal-watch">
          <span className="goal-watch-title">Needs attention</span>
          <ul>
            {watch.map((subject) => {
              const short = goalShortText(subject.buffer!, minimum);
              const subjectTone: GoalTone = subject.buffer!.kind === "above" ? "warning" : "danger";
              return (
                <li key={subject.key}>
                  <GoalRing percentage={subject.percentage} minimum={minimum} tone={subjectTone} size="small" />
                  <span className="goal-watch-name"><strong>{subject.subject}</strong><span>{subject.kind} · {percentageText(subject.percentage)}</span></span>
                  <span className={cn("goal-watch-note", subjectTone)}>{short}</span>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
