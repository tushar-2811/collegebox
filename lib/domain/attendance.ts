import type { AttendanceStatus, GeoPoint, VerificationReason } from "./types";
import { z } from "zod";

export const locationSchema = z.object({
  latitude: z.number().finite().min(-90).max(90),
  longitude: z.number().finite().min(-180).max(180),
  accuracyMetres: z.number().finite().nonnegative().max(100_000),
  capturedAt: z.iso.datetime(),
}).refine((location) => {
  const age = Date.now() - Date.parse(location.capturedAt);
  return age >= -15_000 && age <= 120_000;
}, "Capture a fresh location reading before submitting.");

function validCoordinates(location: GeoPoint) {
  return Number.isFinite(location.latitude) && Math.abs(location.latitude) <= 90 &&
    Number.isFinite(location.longitude) && Math.abs(location.longitude) <= 180 &&
    Number.isFinite(location.accuracyMetres) && location.accuracyMetres >= 0;
}

const EARTH_RADIUS_METRES = 6_371_000;

// A student within this distance of the teacher is verified present...
export const PROXIMITY_THRESHOLD_METRES = 30;
// ...as long as both GPS readings report an accuracy at or better than this.
// Indoor phone readings are commonly 20–50 m, so a stricter limit sends nearby students to review.
export const LOCATION_ACCURACY_LIMIT_METRES = 50;

function toRadians(value: number) {
  return (value * Math.PI) / 180;
}

export function distanceInMetres(a: GeoPoint, b: GeoPoint) {
  const lat1 = toRadians(a.latitude);
  const lat2 = toRadians(b.latitude);
  const deltaLat = toRadians(b.latitude - a.latitude);
  const deltaLon = toRadians(b.longitude - a.longitude);

  const haversine =
    Math.sin(deltaLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(deltaLon / 2) ** 2;

  return 2 * EARTH_RADIUS_METRES * Math.asin(Math.sqrt(haversine));
}

export function classifyCheckIn({
  teacherLocation,
  studentLocation,
}: {
  teacherLocation: GeoPoint | null;
  studentLocation: GeoPoint | null;
}): {
  status: AttendanceStatus;
  reason: VerificationReason;
  distanceMetres: number | null;
} {
  if (!teacherLocation || !validCoordinates(teacherLocation)) {
    return {
      status: "PRESENT_UNVERIFIED",
      reason: "TEACHER_LOCATION_UNAVAILABLE",
      distanceMetres: null,
    };
  }

  if (!studentLocation || !validCoordinates(studentLocation)) {
    return {
      status: "PRESENT_UNVERIFIED",
      reason: "STUDENT_LOCATION_UNAVAILABLE",
      distanceMetres: null,
    };
  }

  const distanceMetres = distanceInMetres(teacherLocation, studentLocation);

  if (teacherLocation.accuracyMetres > LOCATION_ACCURACY_LIMIT_METRES) {
    return {
      status: "PRESENT_UNVERIFIED",
      reason: "TEACHER_ACCURACY_LOW",
      distanceMetres,
    };
  }

  if (studentLocation.accuracyMetres > LOCATION_ACCURACY_LIMIT_METRES) {
    return {
      status: "PRESENT_UNVERIFIED",
      reason: "STUDENT_ACCURACY_LOW",
      distanceMetres,
    };
  }

  if (distanceMetres > PROXIMITY_THRESHOLD_METRES) {
    return {
      status: "PRESENT_UNVERIFIED",
      reason: "OUTSIDE_THRESHOLD",
      distanceMetres,
    };
  }

  return {
    status: "PRESENT_VERIFIED",
    reason: "WITHIN_THRESHOLD",
    distanceMetres,
  };
}

export function attendancePercentage({
  present,
  absent,
}: {
  present: number;
  absent: number;
}) {
  const resolved = present + absent;
  return resolved === 0 ? null : (present / resolved) * 100;
}
