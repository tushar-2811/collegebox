"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import type { MoneyBasicsConfig } from "./config";

// Money basics progress lives on the phone only: which lessons are done and whether the quiz was right first time.
// Nothing here is sent anywhere. Lessons removed from the config simply stop counting.

type Progress = Record<string, { correct: boolean; at: number }>;

const listeners = new Set<() => void>();
const keyFor = (userId: string) => `collegebox.moneyBasics.v1.${userId}`;

function read(key: string) {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function parse(raw: string | null): Progress {
  if (!raw) return {};
  try {
    const value = JSON.parse(raw);
    return value && typeof value === "object" ? value as Progress : {};
  } catch {
    return {};
  }
}

export function useMoneyProgress(userId: string, config: Pick<MoneyBasicsConfig, "lessons" | "coinsPerCorrect">) {
  const key = keyFor(userId);
  const subscribe = useCallback((notify: () => void) => {
    listeners.add(notify);
    const onStorage = (event: StorageEvent) => { if (event.key === key) notify(); };
    window.addEventListener("storage", onStorage);
    return () => { listeners.delete(notify); window.removeEventListener("storage", onStorage); };
  }, [key]);
  // undefined on the server and during hydration, so nothing flashes "0 done" before the phone's progress loads.
  const raw = useSyncExternalStore(subscribe, () => read(key) ?? "", () => undefined);
  const progress = useMemo(() => parse(raw ?? null), [raw]);

  const lessonIds = new Set(config.lessons.map((lesson) => lesson.id));
  const done = Object.keys(progress).filter((id) => lessonIds.has(id));
  const coins = done.filter((id) => progress[id].correct).length * config.coinsPerCorrect;

  const complete = useCallback((lessonId: string, correct: boolean) => {
    const current = parse(read(key));
    // A lesson's coins are earned once; replaying it never takes them away.
    current[lessonId] = { correct: Boolean(current[lessonId]?.correct) || correct, at: Date.now() };
    try {
      window.localStorage.setItem(key, JSON.stringify(current));
    } catch {
      // Private mode or full storage: the lesson still finishes, it just isn't remembered.
    }
    listeners.forEach((notify) => notify());
  }, [key]);

  return { loaded: raw !== undefined, progress, doneCount: done.length, coins, complete };
}
