import type { SessionType } from "@/lib/db/models";

export const sessionTypes = ["LECTURE", "LAB"] as const;

export function sessionTypeOf(session: { sessionType?: SessionType | null }): SessionType {
  return session.sessionType ?? "LECTURE";
}

export function sessionTypeLabel(type: SessionType) {
  return type === "LAB" ? "Lab" : "Lecture";
}

// "Lecture", "Lab · G1" or "Lab · Whole class".
export function sessionKindLabel(session: { sessionType?: SessionType | null; labGroupName?: string | null }) {
  const type = sessionTypeOf(session);
  if (type === "LECTURE") return "Lecture";
  return `Lab · ${session.labGroupName ?? "Whole class"}`;
}

// Splits students evenly into groups in roll-number order: 61 students into 3 groups gives 21/20/20.
export function autoSplitByRoll<T extends { rollNumber: string }>(students: T[], groupIds: string[]) {
  if (!groupIds.length) return new Map<T, string>();
  const ordered = [...students].sort((first, second) => first.rollNumber.localeCompare(second.rollNumber, undefined, { numeric: true }));
  const base = Math.floor(ordered.length / groupIds.length);
  const extra = ordered.length % groupIds.length;
  const assignment = new Map<T, string>();
  let index = 0;
  groupIds.forEach((groupId, groupIndex) => {
    const size = base + (groupIndex < extra ? 1 : 0);
    for (let count = 0; count < size; count += 1) assignment.set(ordered[index++], groupId);
  });
  return assignment;
}
