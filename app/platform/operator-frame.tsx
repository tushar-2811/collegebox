import Link from "next/link";
import type { ReactNode } from "react";
import { Wordmark } from "@/components/wordmark";
import { cn } from "@/lib/utils";

// The operator pages' frame: wordmark, the two operator areas, and a wide content column for tables on desktop.
export function OperatorFrame({ email, current, children }: { email: string; current: "applications" | "pilot" | "waitlist"; children: ReactNode }) {
  return (
    <main className="operator-page">
      <header className="operator-bar">
        <Wordmark />
        <nav className="report-tabs" aria-label="Operator">
          <Link className={cn("report-tab", current === "pilot" && "active")} aria-current={current === "pilot" ? "page" : undefined} href="/platform/pilot">Pilot dashboard</Link>
          <Link className={cn("report-tab", current === "waitlist" && "active")} aria-current={current === "waitlist" ? "page" : undefined} href="/platform/waitlist">Credit waitlist</Link>
          <Link className={cn("report-tab", current === "applications" && "active")} aria-current={current === "applications" ? "page" : undefined} href="/platform">College applications</Link>
        </nav>
        <span className="operator-email">{email}</span>
      </header>
      <div className="operator-content">{children}</div>
    </main>
  );
}

export const PILOT_PERIODS = [7, 30, 90] as const;
export function pilotPeriod(value: string | undefined) {
  const days = Number(value);
  return (PILOT_PERIODS as readonly number[]).includes(days) ? days : 7;
}

export function PeriodChips({ days, href }: { days: number; href: (days: number) => string }) {
  return (
    <div className="date-filter-chips" role="group" aria-label="Period">
      {PILOT_PERIODS.map((option) => <Link key={option} className={cn("filter-chip", option === days && "active")} aria-current={option === days ? "true" : undefined} href={href(option)}>Last {option} days</Link>)}
    </div>
  );
}

export const pct = (part: number, whole: number) => (whole ? `${Math.round((part / whole) * 100)}%` : "—");
export const seconds = (value: number | null) => (value == null ? "—" : value < 60 ? `${value}s` : `${Math.floor(value / 60)}m ${String(value % 60).padStart(2, "0")}s`);
export function ago(date: Date | null, now: number) {
  if (!date) return "Never";
  const minutes = Math.round((now - date.getTime()) / 60_000);
  if (minutes < 60) return `${Math.max(1, minutes)} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const daysAgo = Math.round(hours / 24);
  return daysAgo === 1 ? "Yesterday" : `${daysAgo} days ago`;
}
