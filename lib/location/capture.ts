"use client";

export type LocationReading = { latitude: number; longitude: number; accuracyMetres: number; capturedAt: string };

// The first GPS fix is often coarse (35 m or worse indoors) and sharpens over a few seconds.
// Watch positions briefly and keep the most accurate reading instead of the first one.
export function captureBestLocation({ goodEnoughMetres = 15, maxWaitMs = 8000, onProgress }: { goodEnoughMetres?: number; maxWaitMs?: number; onProgress?: (accuracyMetres: number) => void } = {}) {
  return new Promise<LocationReading>((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error("UNSUPPORTED"));
      return;
    }
    let best: LocationReading | null = null;
    let settled = false;
    const finish = (error?: unknown) => {
      if (settled) return;
      settled = true;
      navigator.geolocation.clearWatch(watchId);
      clearTimeout(timer);
      if (best) resolve(best);
      else reject(error ?? new Error("TIMEOUT"));
    };
    const watchId = navigator.geolocation.watchPosition(
      (position) => {
        const reading = { latitude: position.coords.latitude, longitude: position.coords.longitude, accuracyMetres: position.coords.accuracy, capturedAt: new Date().toISOString() };
        if (!best || reading.accuracyMetres < best.accuracyMetres) {
          best = reading;
          onProgress?.(reading.accuracyMetres);
        }
        if (reading.accuracyMetres <= goodEnoughMetres) finish();
      },
      (error) => finish(error),
      { enableHighAccuracy: true, timeout: maxWaitMs, maximumAge: 0 },
    );
    const timer = setTimeout(() => finish(), maxWaitMs);
  });
}
