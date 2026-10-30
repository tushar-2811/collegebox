"use client";

import { captureBestLocation, type LocationReading } from "@/lib/location/capture";

// Reads the phone's location ahead of the tap, while a class is live (and as the check-in page opens), so "Check in"
// usually has a fresh, precise reading ready instead of making the student wait for GPS. Only runs when the student
// has already allowed location: it never triggers the permission prompt. The reading stays in memory (and this tab's
// session storage, for a full page load) and is used only if it's under a minute old.

const KEY = "collegebox-warm-location";
const FRESH_MS = 60_000;
let latest: LocationReading | null = null;
let inflight: Promise<LocationReading | null> | null = null;

function fresh(reading: LocationReading | null) {
  return reading && Date.now() - Date.parse(reading.capturedAt) < FRESH_MS ? reading : null;
}

function stored() {
  try { return fresh(JSON.parse(window.sessionStorage.getItem(KEY) ?? "null") as LocationReading | null); } catch { return null; }
}

export async function locationAllowed() {
  try {
    return (await navigator.permissions?.query({ name: "geolocation" }))?.state === "granted";
  } catch {
    return false;
  }
}

// Starts a reading unless a fresh one exists or one is already under way. Resolves to the reading, or null.
export async function warmUpLocation() {
  const ready = fresh(latest) ?? stored();
  if (ready) return ready;
  if (inflight) return inflight;
  if (!(await locationAllowed())) return null;
  inflight = captureBestLocation({ maxWaitMs: 10_000 })
    .then((reading) => {
      latest = reading;
      try { window.sessionStorage.setItem(KEY, JSON.stringify(reading)); } catch { /* private mode: memory only */ }
      return reading;
    }, () => null)
    .finally(() => { inflight = null; });
  return inflight;
}

// For the check-in: a fresh warmed-up reading, waiting for one under way; null if there's none.
export async function takeWarmLocation() {
  return fresh(latest) ?? stored() ?? (inflight ? await inflight : null);
}
