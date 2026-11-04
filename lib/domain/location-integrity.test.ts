import { describe, expect, it } from "vitest";
import { locationSuspicion, type LocationSignals } from "./location-integrity";
import type { GeoPoint } from "./types";

const here: GeoPoint = { latitude: 28.6139, longitude: 77.209, accuracyMetres: 14, capturedAt: "2026-11-04T05:00:00.000Z" };
const live: LocationSignals = { readings: 6, distinctPositions: 5, constantAccuracy: false, bestAccuracyMetres: 14, maxJumpMetres: 9, spanMs: 6000 };
const now = new Date("2026-11-04T05:00:05.000Z");

describe("fake location signs", () => {
  it("passes an ordinary indoor reading that wobbles a little", () => {
    expect(locationSuspicion({ location: here, signals: live }, now)).toBeNull();
  });

  it("flags a reading more precise than a phone manages indoors", () => {
    expect(locationSuspicion({ location: { ...here, accuracyMetres: 1 }, signals: live }, now)).toBe("too_precise");
    expect(locationSuspicion({ location: { ...here, accuracyMetres: 0 } }, now)).toBe("too_precise");
  });

  it("flags precise readings that never move at all", () => {
    expect(locationSuspicion({ location: { ...here, accuracyMetres: 5 }, signals: { ...live, distinctPositions: 1, constantAccuracy: true, bestAccuracyMetres: 5 } }, now)).toBe("frozen");
  });

  it("doesn't flag repeated rough Wi-Fi positions, or too few readings to tell", () => {
    expect(locationSuspicion({ location: { ...here, accuracyMetres: 30 }, signals: { ...live, distinctPositions: 1, constantAccuracy: true, bestAccuracyMetres: 30 } }, now)).toBeNull();
    expect(locationSuspicion({ location: here, signals: { ...live, readings: 2, distinctPositions: 1, constantAccuracy: true } }, now)).toBeNull();
  });

  it("flags a jump of hundreds of metres within seconds", () => {
    expect(locationSuspicion({ location: here, signals: { ...live, maxJumpMetres: 2400 } }, now)).toBe("jump");
  });

  it("flags travel from the last check-in faster than a car", () => {
    const home = { ...here, latitude: 28.7041 }; // about 10 km north
    expect(locationSuspicion({ location: here, previous: { location: home, at: new Date(now.getTime() - 5 * 60_000) } }, now)).toBe("impossible_travel");
    expect(locationSuspicion({ location: here, previous: { location: home, at: new Date(now.getTime() - 2 * 3_600_000) } }, now)).toBeNull();
  });

  it("has nothing to judge without a location", () => {
    expect(locationSuspicion({ location: null, signals: live }, now)).toBeNull();
  });
});
