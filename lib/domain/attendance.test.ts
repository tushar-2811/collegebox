import { describe, expect, it } from "vitest";
import { attendancePercentage, classifyCheckIn, distanceInMetres, locationSchema } from "./attendance";
import type { GeoPoint } from "./types";

const teacher: GeoPoint = { latitude: 28.6139, longitude: 77.209, accuracyMetres: 8, capturedAt: "2026-08-25T05:00:00.000Z" };

describe("attendance classification", () => {
  it("verifies a high-quality reading inside 30 metres", () => {
    const student = { ...teacher, latitude: 28.6140 };
    const result = classifyCheckIn({ teacherLocation: teacher, studentLocation: student });
    expect(result.status).toBe("PRESENT_VERIFIED");
    expect(result.distanceMetres).toBeLessThan(30);
  });

  it("sends a distant reading to teacher review", () => {
    const student = { ...teacher, latitude: 28.6150 };
    expect(classifyCheckIn({ teacherLocation: teacher, studentLocation: student })).toMatchObject({ status: "PRESENT_UNVERIFIED", reason: "OUTSIDE_THRESHOLD" });
  });

  it("sends low-accuracy readings to review even when nearby", () => {
    const student = { ...teacher, accuracyMetres: 52 };
    expect(classifyCheckIn({ teacherLocation: teacher, studentLocation: student })).toMatchObject({ status: "PRESENT_UNVERIFIED", reason: "STUDENT_ACCURACY_LOW" });
  });

  it("verifies a nearby student when indoor readings are accurate to 35 m", () => {
    const student = { ...teacher, latitude: 28.61394, accuracyMetres: 22 };
    expect(classifyCheckIn({ teacherLocation: { ...teacher, accuracyMetres: 35 }, studentLocation: student })).toMatchObject({ status: "PRESENT_VERIFIED", reason: "WITHIN_THRESHOLD" });
  });

  it("accepts accuracy at exactly 50 m and rejects anything weaker", () => {
    const student = { ...teacher, latitude: 28.61394 };
    expect(classifyCheckIn({ teacherLocation: { ...teacher, accuracyMetres: 50 }, studentLocation: { ...student, accuracyMetres: 50 } }).status).toBe("PRESENT_VERIFIED");
    expect(classifyCheckIn({ teacherLocation: { ...teacher, accuracyMetres: 50.5 }, studentLocation: student })).toMatchObject({ status: "PRESENT_UNVERIFIED", reason: "TEACHER_ACCURACY_LOW" });
  });

  it("still requires the student to be within 30 m", () => {
    const student = { ...teacher, latitude: 28.61421 };
    const result = classifyCheckIn({ teacherLocation: teacher, studentLocation: student });
    expect(result.distanceMetres).toBeGreaterThan(30);
    expect(result).toMatchObject({ status: "PRESENT_UNVERIFIED", reason: "OUTSIDE_THRESHOLD" });
  });

  it("calculates distance symmetrically", () => {
    const student = { ...teacher, longitude: 77.2092 };
    expect(distanceInMetres(teacher, student)).toBeCloseTo(distanceInMetres(student, teacher), 8);
  });
});

describe("attendance percentage", () => {
  it("uses resolved present and absent records", () => expect(attendancePercentage({ present: 18, absent: 2 })).toBe(90));
  it("does not invent a percentage without classes", () => expect(attendancePercentage({ present: 0, absent: 0 })).toBeNull());
});

describe("location input safety", () => {
  it("rejects invalid latitude even if the distance formula wraps around", () => {
    expect(classifyCheckIn({ teacherLocation: teacher, studentLocation: { ...teacher, latitude: 360 } }).status).toBe("PRESENT_UNVERIFIED");
  });

  it("accepts a fresh bounded reading and rejects stale or future readings", () => {
    const reading = { ...teacher, capturedAt: new Date().toISOString() };
    expect(locationSchema.safeParse(reading).success).toBe(true);
    expect(locationSchema.safeParse({ ...reading, capturedAt: new Date(Date.now() - 121_000).toISOString() }).success).toBe(false);
    expect(locationSchema.safeParse({ ...reading, capturedAt: new Date(Date.now() + 16_000).toISOString() }).success).toBe(false);
  });

  it("rejects out-of-range and non-finite coordinates", () => {
    const reading = { ...teacher, capturedAt: new Date().toISOString() };
    expect(locationSchema.safeParse({ ...reading, longitude: 181 }).success).toBe(false);
    expect(locationSchema.safeParse({ ...reading, latitude: Infinity }).success).toBe(false);
    expect(locationSchema.safeParse({ ...reading, accuracyMetres: -1 }).success).toBe(false);
  });
});

