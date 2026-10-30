"use client";

import { KeyRound, Radio, ScanLine, UserCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { ButtonLink } from "@/components/ui/button";
import { warmUpLocation } from "@/lib/location/warm-up";

type LiveClass = { id: string; subject: string; className: string; sessionType: "LECTURE" | "LAB"; labGroupName: string | null; teacher: string; closesAt: string; requireCode: boolean; manual?: boolean };

// Shows the student's classes that are taking attendance right now, with one tap to check in. It checks every 20
// seconds while the page is open, so a class appears as soon as the teacher starts it.
export function LiveClassCard() {
  const [classes, setClasses] = useState<LiveClass[]>([]);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    let active = true;
    const load = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const response = await fetch("/api/v1/check-ins/live", { cache: "no-store" });
        const body = (await response.json().catch(() => null)) as { classes?: LiveClass[] } | null;
        if (active && response.ok) setClasses(body?.classes ?? []);
      } catch { /* offline: keep what is shown */ }
    };
    void load();
    const poll = window.setInterval(() => void load(), 20_000);
    const clock = window.setInterval(() => setNow(Date.now()), 1000);
    document.addEventListener("visibilitychange", load);
    return () => { active = false; window.clearInterval(poll); window.clearInterval(clock); document.removeEventListener("visibilitychange", load); };
  }, []);

  // While a class the student can check in to is live, keep a fresh location reading ready for the tap.
  const checkable = classes.some((item) => !item.manual && new Date(item.closesAt).getTime() > now);
  useEffect(() => {
    if (!checkable) return;
    const warm = () => { if (document.visibilityState === "visible") void warmUpLocation(); };
    warm();
    const timer = window.setInterval(warm, 45_000);
    document.addEventListener("visibilitychange", warm);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", warm); };
  }, [checkable]);

  const open = classes.filter((item) => new Date(item.closesAt).getTime() > now);
  if (!open.length) return null;
  return (
    <section className="live-class-list" aria-label="Classes taking attendance now">
      {open.map((item) => {
        const left = Math.max(0, Math.ceil((new Date(item.closesAt).getTime() - now) / 1000));
        const type = item.sessionType === "LAB" ? (item.labGroupName ? `Lab · ${item.labGroupName}` : "Lab") : "Lecture";
        return (
          <div className="live-class-card" key={item.id} role="status">
            <span className="live-dot" aria-hidden><Radio size={18} /></span>
            <div className="live-class-text">
              <strong>{item.subject} · {type} {item.manual ? "attendance has started" : "is open"}</strong>
              <span>{item.className} · {item.teacher} · <b>{Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}</b> left</span>
            </div>
            {item.manual
              ? <span className="live-class-manual"><UserCheck size={17} aria-hidden /> Your teacher is marking attendance</span>
              : item.requireCode
              ? <ButtonLink href="/student/check-in" size="large"><KeyRound size={19} /> Enter code</ButtonLink>
              : <ButtonLink href={`/student/check-in?session=${item.id}`} size="large"><ScanLine size={19} /> Check in</ButtonLink>}
          </div>
        );
      })}
    </section>
  );
}
