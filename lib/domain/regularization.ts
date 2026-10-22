import type { AttendanceStatus } from "@/lib/domain/types";

export const MAX_REGULARIZATION_ATTEMPTS = 2;

export type RegularizationState = "PENDING" | "APPROVED" | "REJECTED" | "CLOSED";

export type RegularizationBlock =
  | "NOT_ABSENT"
  | "SESSION_OPEN"
  | "NOT_CURRENT_TERM"
  | "PENDING_EXISTS"
  | "ALREADY_APPROVED"
  | "NO_ATTEMPTS_LEFT";

export const regularizationBlockMessages: Record<RegularizationBlock, string> = {
  NOT_ABSENT: "Only sessions where you were marked absent can be regularized.",
  SESSION_OPEN: "This session is still open. Check in instead.",
  NOT_CURRENT_TERM: "Regularization is available only for sessions in your current semester.",
  PENDING_EXISTS: "A regularization request is already waiting for your teacher.",
  ALREADY_APPROVED: "This session has already been regularized.",
  NO_ATTEMPTS_LEFT: "Your teacher has already reviewed both requests for this session.",
};

type PreviousRequest = { attempt: number; status: RegularizationState };

export function nextAttempt(previous: PreviousRequest[]) {
  const used = previous.reduce((highest, request) => Math.max(highest, request.attempt), 0);
  return used < MAX_REGULARIZATION_ATTEMPTS ? used + 1 : null;
}

export function canRequestRegularization({ recordStatus, sessionState, sessionTermId, currentTermId, previous }: {
  recordStatus: AttendanceStatus;
  sessionState: "OPEN" | "CLOSED" | "CANCELLED";
  sessionTermId: string;
  currentTermId: string | null;
  previous: PreviousRequest[];
}): { ok: true; attempt: number } | { ok: false; reason: RegularizationBlock } {
  if (previous.some((request) => request.status === "APPROVED")) return { ok: false, reason: "ALREADY_APPROVED" };
  if (previous.some((request) => request.status === "PENDING")) return { ok: false, reason: "PENDING_EXISTS" };
  if (sessionState !== "CLOSED") return { ok: false, reason: "SESSION_OPEN" };
  if (recordStatus !== "ABSENT") return { ok: false, reason: "NOT_ABSENT" };
  if (!currentTermId || currentTermId !== sessionTermId) return { ok: false, reason: "NOT_CURRENT_TERM" };
  const attempt = nextAttempt(previous);
  return attempt ? { ok: true, attempt } : { ok: false, reason: "NO_ATTEMPTS_LEFT" };
}

export function regularizedReason(studentReason: string) {
  const reason = `Regularized: ${studentReason.trim().replace(/\s+/g, " ")}`;
  return reason.length > 200 ? `${reason.slice(0, 199)}…` : reason;
}
