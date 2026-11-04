"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { LocationReading } from "@/lib/location/capture";
import { distanceInMetres } from "@/lib/domain/attendance";
import type { LocationSignals } from "@/lib/domain/location-integrity";
import { locationAllowed, peekWarmLocation, rememberLocation } from "@/lib/location/warm-up";

// Keeps the phone's location live while the check-in or start-attendance page is open, so the reading is already
// there (and sharpening) by the time the person taps. Watching starts by itself when location is already allowed;
// otherwise `start()` asks, on the tap. The most precise recent reading is kept, and a newer one replaces it once it's
// half a minute old, so what's sent is always recent.

const REPLACE_AFTER_MS = 30_000;
// The server accepts readings up to two minutes old; anything older than this is read again first.
const USABLE_FOR_MS = 60_000;
// Some phones go quiet without an error; with nothing after this long the watch is restarted.
const RESTART_AFTER_MS = 12_000;
// The raw readings kept for the fake-location check: the last minute, at most this many.
const HISTORY_SIZE = 30;
// Movement between two readings this close in time counts as a jump.
const JUMP_WINDOW_MS = 10_000;

export type LiveStatus = "off" | "watching" | "blocked" | "unsupported";

const usable = (reading: LocationReading | null) => reading && Date.now() - Date.parse(reading.capturedAt) < USABLE_FOR_MS ? reading : null;

export function useLiveLocation() {
  const [reading, setReading] = useState<LocationReading | null>(null);
  const [status, setStatus] = useState<LiveStatus>("off");
  const best = useRef<LocationReading | null>(null);
  const state = useRef<LiveStatus>("off");
  const watchId = useRef<number | null>(null);
  const restartTimer = useRef<number | null>(null);
  const listeners = useRef(new Set<() => void>());
  const history = useRef<{ reading: LocationReading; at: number }[]>([]);

  const changed = useCallback(() => { for (const listener of listeners.current) listener(); }, []);
  const setLive = useCallback((next: LiveStatus) => { state.current = next; setStatus(next); changed(); }, [changed]);

  const accept = useCallback((next: LocationReading) => {
    const current = best.current;
    if (current && next.accuracyMetres >= current.accuracyMetres && Date.now() - Date.parse(current.capturedAt) < REPLACE_AFTER_MS) return;
    best.current = next;
    setReading(next);
    rememberLocation(next);
    changed();
  }, [changed]);

  const stop = useCallback(() => {
    if (watchId.current !== null) navigator.geolocation.clearWatch(watchId.current);
    if (restartTimer.current !== null) window.clearTimeout(restartTimer.current);
    watchId.current = null;
    restartTimer.current = null;
  }, []);

  const start = useCallback(function begin() {
    if (watchId.current !== null) return;
    if (!navigator.geolocation) { setLive("unsupported"); return; }
    setLive("watching");
    const startedAt = Date.now();
    watchId.current = navigator.geolocation.watchPosition(
      (position) => {
        const next = { latitude: position.coords.latitude, longitude: position.coords.longitude, accuracyMetres: position.coords.accuracy, capturedAt: new Date().toISOString() };
        history.current = [...history.current, { reading: next, at: Date.now() }].slice(-HISTORY_SIZE);
        accept(next);
      },
      // Code 1 is a refusal. Anything else is a weak signal: the phone keeps trying, and so do we.
      (error) => { if (error.code === 1) { stop(); setLive("blocked"); } },
      { enableHighAccuracy: true, maximumAge: 0 },
    );
    restartTimer.current = window.setTimeout(() => {
      const last = best.current;
      if (state.current === "watching" && (!last || Date.parse(last.capturedAt) < startedAt)) { stop(); begin(); }
    }, RESTART_AFTER_MS);
  }, [accept, setLive, stop]);

  // Reads again from scratch, for "Try again" or when the last reading has gone stale.
  const restart = useCallback(() => { stop(); start(); }, [start, stop]);

  // Resolves with a recent reading once one is at least this precise, or with the best recent one when time runs out
  // (null if there's none). Rejects with BLOCKED or UNSUPPORTED when location can't be read at all.
  const waitFor = useCallback((goodEnoughMetres: number, maxWaitMs: number) => new Promise<LocationReading | null>((resolve, reject) => {
    const finish = (error?: Error) => {
      listeners.current.delete(check);
      window.clearTimeout(timer);
      if (error) reject(error);
      else resolve(usable(best.current));
    };
    function check() {
      if (state.current === "blocked") finish(new Error("BLOCKED"));
      else if (state.current === "unsupported") finish(new Error("UNSUPPORTED"));
      else { const ready = usable(best.current); if (ready && ready.accuracyMetres <= goodEnoughMetres) finish(); }
    }
    const timer = window.setTimeout(() => finish(), maxWaitMs);
    listeners.current.add(check);
    if (!usable(best.current)) start();
    check();
  }), [start]);

  // How the readings behaved while the page was open (every reading, not just the best), for the server's check for
  // fake-GPS apps: how many, whether they ever moved or changed accuracy, and the biggest jump between close readings.
  const signals = useCallback((): LocationSignals => {
    const cutoff = Date.now() - USABLE_FOR_MS;
    const recent = history.current.filter((item) => item.at >= cutoff);
    let maxJumpMetres = 0;
    for (let index = 1; index < recent.length; index += 1) {
      if (recent[index].at - recent[index - 1].at <= JUMP_WINDOW_MS) maxJumpMetres = Math.max(maxJumpMetres, distanceInMetres(recent[index - 1].reading, recent[index].reading));
    }
    return {
      readings: recent.length,
      distinctPositions: new Set(recent.map(({ reading }) => `${reading.latitude},${reading.longitude}`)).size,
      constantAccuracy: new Set(recent.map(({ reading }) => reading.accuracyMetres)).size <= 1,
      bestAccuracyMetres: recent.length ? Math.min(...recent.map(({ reading }) => reading.accuracyMetres)) : null,
      maxJumpMetres: Math.round(maxJumpMetres),
      spanMs: recent.length ? recent[recent.length - 1].at - recent[0].at : 0,
    };
  }, []);

  // A reading from the home screen moments ago is shown straight away; watching starts if location is allowed.
  useEffect(() => {
    let active = true;
    queueMicrotask(() => { const warm = peekWarmLocation(); if (active && warm) accept(warm); });
    void locationAllowed().then((allowed) => { if (active && allowed) start(); });
    return () => { active = false; stop(); };
  }, [accept, start, stop]);

  return { reading, status, start, restart, waitFor, signals };
}
