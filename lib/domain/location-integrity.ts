import { z } from "zod";
import { distanceInMetres } from "./attendance";
import type { GeoPoint } from "./types";

// Signs that a check-in's location came from a fake-GPS app rather than the phone's own GPS. Android tells native apps
// when a location is mocked, but browsers don't pass that on, so we look at what fake locations give away instead:
// a reading too precise for a phone indoors, readings that never move or wobble at all, a jump of hundreds of metres
// in seconds, or travel between two check-ins faster than any vehicle. None is proof, so a flagged check-in goes to the
// teacher's review rather than being refused.

// What the phone reported while the check-in page was open, summarised on the phone.
export const locationSignalsSchema = z.object({
  readings: z.number().int().min(0).max(1000),
  distinctPositions: z.number().int().min(0).max(1000),
  constantAccuracy: z.boolean(),
  bestAccuracyMetres: z.number().finite().min(0).max(100_000).nullable(),
  maxJumpMetres: z.number().finite().min(0).max(40_000_000),
  spanMs: z.number().finite().min(0).max(3_600_000),
});
export type LocationSignals = z.infer<typeof locationSignalsSchema>;

// Phones don't get below 2 m indoors; fake-GPS apps commonly report 0–1 m.
const TOO_PRECISE_METRES = 2;
// Real readings wobble a little each time; several identical ones, all claiming to be precise, are frozen.
const FROZEN_MIN_READINGS = 4;
const FROZEN_MIN_SPAN_MS = 3000;
// Wi-Fi-only positions can repeat exactly, but they are rough (usually 15 m or worse); a frozen precise one isn't.
const FROZEN_PRECISE_METRES = 12;
const JUMP_METRES = 500;
// Two check-ins far apart and closer together in time than a car could manage.
const TRAVEL_MIN_METRES = 2000;
const TRAVEL_MAX_KMH = 120;

export type Suspicion = "too_precise" | "frozen" | "jump" | "impossible_travel";

export function locationSuspicion({ location, signals, previous }: {
  location: GeoPoint | null;
  signals?: LocationSignals | null;
  previous?: { location: GeoPoint; at: Date } | null;
}, now = new Date()): Suspicion | null {
  if (!location) return null;
  if (location.accuracyMetres < TOO_PRECISE_METRES) return "too_precise";
  if (signals) {
    if (signals.maxJumpMetres > JUMP_METRES) return "jump";
    if (signals.readings >= FROZEN_MIN_READINGS && signals.spanMs >= FROZEN_MIN_SPAN_MS && signals.distinctPositions === 1 && signals.constantAccuracy && (signals.bestAccuracyMetres ?? Infinity) <= FROZEN_PRECISE_METRES) return "frozen";
  }
  if (previous) {
    const metres = distanceInMetres(previous.location, location);
    const hours = Math.max(now.getTime() - previous.at.getTime(), 60_000) / 3_600_000;
    if (metres > TRAVEL_MIN_METRES && metres / 1000 / hours > TRAVEL_MAX_KMH) return "impossible_travel";
  }
  return null;
}
