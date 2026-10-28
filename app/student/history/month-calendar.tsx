import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { PendingLink } from "@/components/pending-controls";
import type { CalendarClass } from "@/lib/data/student-calendar";
import { addMonths, monthLabel, monthWeeks } from "@/lib/domain/date-range";
import type { AttendanceStatus } from "@/lib/domain/types";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const tone = (status: AttendanceStatus) => status === "PRESENT_VERIFIED" || status === "PRESENT_MANUAL" ? "present" : status === "PRESENT_UNVERIFIED" ? "review" : "absent";
const toneLabel = { present: "present", review: "in review", absent: "absent" };

// A month of classes with one dot per class: green present, amber in review, red absent. Each day links to that day's
// classes in the list view.
export function MonthCalendar({ month, today, days, href }: { month: string; today: string; days: Record<string, CalendarClass[]>; href: (params: Record<string, string>) => string }) {
  const next = addMonths(month, 1);
  return (
    <div className="month-calendar">
      <div className="month-calendar-nav">
        <PendingLink className="button button-ghost" href={href({ view: "calendar", month: addMonths(month, -1) })} aria-label="Previous month"><ChevronLeft size={18} /></PendingLink>
        <h2>{monthLabel(month)}</h2>
        {next <= today.slice(0, 7) ? <PendingLink className="button button-ghost" href={href({ view: "calendar", month: next })} aria-label="Next month"><ChevronRight size={18} /></PendingLink> : <span className="month-calendar-spacer" />}
      </div>
      <div className="month-calendar-grid" role="grid" aria-label={`Classes in ${monthLabel(month)}`}>
        {WEEKDAYS.map((day) => <div className="month-calendar-weekday" role="columnheader" key={day}>{day}</div>)}
        {monthWeeks(month).flat().map((day, index) => {
          if (!day) return <div className="month-calendar-day empty" key={`empty-${index}`} aria-hidden />;
          const classes = days[day] ?? [];
          const counts = classes.reduce<Record<string, number>>((all, item) => ({ ...all, [tone(item.status)]: (all[tone(item.status)] ?? 0) + 1 }), {});
          const summary = classes.length ? Object.entries(counts).map(([key, count]) => `${count} ${toneLabel[key as keyof typeof toneLabel]}`).join(", ") : "no classes";
          const label = `${new Date(`${day}T12:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "long", timeZone: "UTC" })}: ${summary}`;
          const body = (
            <>
              <span className="month-calendar-date">{Number(day.slice(8))}</span>
              <span className="month-calendar-dots" aria-hidden>{classes.slice(0, 6).map((item, position) => <span key={position} className={`dot ${tone(item.status)}`} title={`${item.time} · ${item.subject}`} />)}{classes.length > 6 ? <span className="month-calendar-more">+{classes.length - 6}</span> : null}</span>
            </>
          );
          return classes.length
            ? <Link role="gridcell" className={`month-calendar-day${day === today ? " today" : ""}`} key={day} href={href({ from: day, to: day })} aria-label={label}>{body}</Link>
            : <div role="gridcell" className={`month-calendar-day${day === today ? " today" : ""}`} key={day} aria-label={label}>{body}</div>;
        })}
      </div>
      <p className="month-calendar-legend"><span><span className="dot present" /> Present</span><span><span className="dot review" /> In review</span><span><span className="dot absent" /> Absent</span><span>Tap a day to see its classes.</span></p>
    </div>
  );
}
