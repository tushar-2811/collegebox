import type { AttendanceStatus } from "@/lib/domain/types";

// The History page's status filter, matching the student home tiles: Present counts verified and teacher-approved
// classes, Awaiting review counts check-ins the teacher hasn't decided, Absent counts the rest of the classes held.
export const HISTORY_STATUSES = ["present", "absent", "review"] as const;
export type HistoryStatus = (typeof HISTORY_STATUSES)[number];

export const historyStatusLabel: Record<HistoryStatus, string> = { present: "Present", absent: "Absent", review: "Awaiting review" };

export const historyStatusRecords: Record<HistoryStatus, AttendanceStatus[]> = {
  present: ["PRESENT_VERIFIED", "PRESENT_MANUAL"],
  absent: ["ABSENT"],
  review: ["PRESENT_UNVERIFIED"],
};

export function parseHistoryStatus(value: unknown): HistoryStatus | null {
  return typeof value === "string" && (HISTORY_STATUSES as readonly string[]).includes(value) ? (value as HistoryStatus) : null;
}

// Counts for the filter chips from per-status record counts.
export function historyStatusCounts(byStatus: { _id: AttendanceStatus; n: number }[]) {
  const count = (statuses: AttendanceStatus[]) => byStatus.filter((entry) => statuses.includes(entry._id)).reduce((sum, entry) => sum + entry.n, 0);
  return { all: byStatus.reduce((sum, entry) => sum + entry.n, 0), present: count(historyStatusRecords.present), absent: count(historyStatusRecords.absent), review: count(historyStatusRecords.review) };
}
