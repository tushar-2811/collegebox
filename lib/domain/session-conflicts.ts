import { sessionKindLabel } from "@/lib/domain/lab-groups";
import type { SessionType } from "@/lib/db/models";

// Who may open attendance at the same time. A teacher runs one session at a time. A class runs one session at a
// time, except that labs for different lab groups may run side by side (usually with different teachers).
export type OpenSessionSummary = { id: string; teacherId: string; teacherName: string; classKey: string; className: string; sessionType?: SessionType | null; labGroupId?: string | null; labGroupName?: string | null; closesAt: Date };
export type NewSessionSlot = { teacherId: string; classKey: string; labGroupId: string | null };
export type SessionConflict = { reason: "TEACHER_BUSY" | "CLASS_BUSY"; session: OpenSessionSummary };

export function findSessionConflict(slot: NewSessionSlot, open: OpenSessionSummary[]): SessionConflict | null {
  const own = open.find((session) => session.teacherId === slot.teacherId);
  if (own) return { reason: "TEACHER_BUSY", session: own };
  const clash = open.find((session) => session.classKey === slot.classKey && (slot.labGroupId === null || !session.labGroupId || session.labGroupId === slot.labGroupId));
  return clash ? { reason: "CLASS_BUSY", session: clash } : null;
}

export function sessionConflictMessage(conflict: SessionConflict, timezone: string) {
  const { session } = conflict;
  const until = session.closesAt.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: timezone });
  const what = `${session.className} (${sessionKindLabel(session)})`;
  return conflict.reason === "TEACHER_BUSY"
    ? `You already have attendance open for ${what} until ${until}. Close it before starting another session.`
    : `${session.teacherName} already has attendance open for ${what} until ${until}. Wait for it to close, or ask them to close it.`;
}
