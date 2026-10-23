import { fromZonedTime } from "date-fns-tz";
import type { AttendanceStatus } from "./types";

export function institutionDayBoundary(value: string, timezone: string, nextDay = false) {
  const calendar = new Date(`${value}T00:00:00Z`);
  if (nextDay) calendar.setUTCDate(calendar.getUTCDate() + 1);
  return fromZonedTime(`${calendar.toISOString().slice(0, 10)}T00:00:00`, timezone);
}

export function spreadsheetText(value: string) {
  return /^[\s\u0000-\u001f]*[=+@-]/.test(value) || /^[\t\r\n]/.test(value) ? `'${value}` : value;
}

// total = classes held while the student was on the roster (open, unmarked sessions are not counted yet).
// Check-ins awaiting teacher review count as absent until approved, and are also tallied in pendingReview.
export type AttendanceTotals = { total: number; present: number; absent: number; pendingReview: number };

export function emptyTotals(): AttendanceTotals {
  return { total: 0, present: 0, absent: 0, pendingReview: 0 };
}

export function isPresent(status: AttendanceStatus) {
  return status === "PRESENT_VERIFIED" || status === "PRESENT_MANUAL";
}

export function countAttendance(status: AttendanceStatus, totals: AttendanceTotals) {
  if (status === "NOT_MARKED") return totals;
  totals.total += 1;
  if (isPresent(status)) totals.present += 1;
  else totals.absent += 1;
  if (status === "PRESENT_UNVERIFIED") totals.pendingReview += 1;
  return totals;
}

export function attendanceRate(totals: Pick<AttendanceTotals, "present" | "total">) {
  return totals.total ? (100 * totals.present) / totals.total : null;
}

export function percentageText(value: number | null) {
  return value === null ? "—" : `${value.toFixed(1)}%`;
}

export function summaryPercentage(totals: Pick<AttendanceTotals, "present" | "total">) {
  const rate = attendanceRate(totals);
  return rate === null ? "" : `${rate.toFixed(1)}%`;
}