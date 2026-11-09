"use client";

import { ArrowRight, Coins } from "lucide-react";
import Link from "next/link";
import type { MoneyBasicsConfig } from "@/lib/student-money/config";
import { useMoneyProgress } from "@/lib/student-money/progress";

// The small "Money basics" card on the student home. Copy comes from config; progress from this phone.
export function MoneyBasicsTeaser({ userId, config }: { userId: string; config: Pick<MoneyBasicsConfig, "lessons" | "coinsPerCorrect" | "copy"> }) {
  const { loaded, doneCount, coins } = useMoneyProgress(userId, config);
  const total = config.lessons.length;
  const started = loaded && doneCount > 0;
  const finished = loaded && doneCount >= total;

  return (
    <Link href="/student/money" className="money-teaser">
      <span className="money-teaser-emojis" aria-hidden>
        {config.lessons.slice(0, 3).map((lesson) => <span key={lesson.id} className={`accent-${lesson.accent}`}>{lesson.emoji}</span>)}
      </span>
      <span className="money-teaser-text">
        <strong>{config.copy.homeTitle}</strong>
        <span>{started ? `${doneCount} of ${total} lessons done${coins ? ` · ${coins} coins` : ""}` : config.copy.homeBody}</span>
        {loaded ? <span className="money-teaser-track" aria-hidden><span style={{ width: `${Math.round((doneCount / Math.max(1, total)) * 100)}%` }} /></span> : null}
      </span>
      <span className="money-teaser-cta">
        {finished ? <><Coins size={16} aria-hidden /> {coins}</> : <>{started ? config.copy.homeCtaResume : config.copy.homeCta} <ArrowRight size={16} aria-hidden /></>}
      </span>
    </Link>
  );
}
