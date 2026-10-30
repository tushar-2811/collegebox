"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import type { OpenSessionSummary } from "@/lib/data/teacher-open-session";

// "Attendance in progress" on every teacher page while one of their sessions is open, so closing the tab or app
// mid-session never loses it: one tap goes back. Checks on load, when the app comes back to the screen, and every
// 30 seconds; hidden on that session's own page and once the time is up.
export function OngoingSessionBar() {
  const pathname = usePathname();
  const [session, setSession] = useState<OpenSessionSummary | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    let active = true;
    const load = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const response = await fetch("/api/v1/sessions/open", { cache: "no-store" });
        const body = (await response.json().catch(() => null)) as { session?: OpenSessionSummary | null } | null;
        if (active && response.ok) setSession(body?.session ?? null);
      } catch { /* offline: keep what is shown */ }
    };
    void load();
    const poll = window.setInterval(() => void load(), 30_000);
    const clock = window.setInterval(() => setNow(Date.now()), 1000);
    document.addEventListener("visibilitychange", load);
    return () => { active = false; window.clearInterval(poll); window.clearInterval(clock); document.removeEventListener("visibilitychange", load); };
  }, [pathname]);

  if (!session || pathname === `/teacher/session/${session.id}`) return null;
  const left = Math.ceil((new Date(session.closesAt).getTime() - now) / 1000);
  if (left <= 0) return null;
  const kind = session.sessionType === "LAB" ? (session.labGroupName ? `Lab · ${session.labGroupName}` : "Lab") : "Lecture";
  return (
    <Link className="ongoing-session-bar" href={`/teacher/session/${session.id}`} aria-label={`Attendance in progress for ${session.subject}. Open it.`}>
      <span className="live-dot" aria-hidden />
      <span className="ongoing-session-text">
        <strong>{session.manual ? "Manual attendance" : "Attendance in progress"} · <span className="ongoing-session-time">{Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")} left</span></strong>
        <span>{session.subject} · {kind} · {session.className}</span>
      </span>
      <span className="ongoing-session-open">Open <ChevronRight size={16} aria-hidden /></span>
    </Link>
  );
}
