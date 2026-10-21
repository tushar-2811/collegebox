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

export function csvCell(value: string) {
  return `"${spreadsheetText(value).replaceAll('"', '""')}"`;
}

export type AttendanceTotals = { total: number; present: number; absent: number; unresolved: number };

export function countAttendance(status: AttendanceStatus, totals: AttendanceTotals) {
  totals.total += 1;
  if (status === "PRESENT_VERIFIED" || status === "PRESENT_MANUAL") totals.present += 1;
  else if (status === "ABSENT") totals.absent += 1;
  else totals.unresolved += 1;
  return totals;
}

export function summaryPercentage(totals: AttendanceTotals) {
  const resolved = totals.present + totals.absent;
  return resolved ? `${(100 * totals.present / resolved).toFixed(1)}%` : "";
}