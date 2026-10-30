// A student's regularization requests as they think of them: one entry per request they sent (one subject, possibly
// several classes), with a single status. Teachers decide class by class, so a request can end up partly approved.

export type RequestState = "PENDING" | "APPROVED" | "REJECTED";
export type RequestItem = { id: string; groupId: string; recordId: string; status: RequestState; attempt: number; reason: string; decisionNote: string | null; createdAt: Date; decidedAt: Date | null; subject: string; subjectKey: string; kind: string; teacher: string; sessionDate: Date };
export type RequestSummary = {
  id: string;
  subject: string;
  // "Subject|SESSION_TYPE", the Regularize page's subject filter, for asking again.
  subjectKey: string;
  kind: string;
  teacher: string;
  reason: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | "PARTLY_APPROVED";
  createdAt: Date;
  decidedAt: Date | null;
  classes: { id: string; sessionDate: Date; status: RequestState }[];
  approved: number;
  declined: number;
  pending: number;
  notes: string[];
  // A class declined on the first attempt and not yet asked about again: the student may ask once more.
  canAskAgain: boolean;
};

export function summarizeRequests(items: RequestItem[]): RequestSummary[] {
  const askedTwice = new Set(items.filter((item) => item.attempt > 1).map((item) => item.recordId));
  const groups = new Map<string, RequestItem[]>();
  for (const item of items) groups.set(item.groupId, [...(groups.get(item.groupId) ?? []), item]);
  const summaries = [...groups.entries()].map(([id, group]): RequestSummary => {
    const first = group[0];
    const count = (status: RequestState) => group.filter((item) => item.status === status).length;
    const approved = count("APPROVED");
    const declined = count("REJECTED");
    const pending = count("PENDING");
    const status = pending ? "PENDING" : declined === 0 ? "APPROVED" : approved === 0 ? "REJECTED" : "PARTLY_APPROVED";
    const decided = group.map((item) => item.decidedAt).filter((value): value is Date => value instanceof Date);
    return {
      id,
      subject: first.subject,
      subjectKey: first.subjectKey,
      kind: first.kind,
      teacher: first.teacher,
      reason: first.reason,
      status,
      createdAt: first.createdAt,
      decidedAt: pending || !decided.length ? null : new Date(Math.max(...decided.map((value) => value.getTime()))),
      classes: [...group].sort((a, b) => a.sessionDate.getTime() - b.sessionDate.getTime()).map((item) => ({ id: item.id, sessionDate: item.sessionDate, status: item.status })),
      approved,
      declined,
      pending,
      notes: [...new Set(group.map((item) => item.decisionNote?.trim()).filter((note): note is string => Boolean(note)))],
      canAskAgain: group.some((item) => item.status === "REJECTED" && item.attempt === 1 && !askedTwice.has(item.recordId)),
    };
  });
  // Waiting requests first, then the most recently sent.
  return summaries.sort((a, b) => Number(b.status === "PENDING") - Number(a.status === "PENDING") || b.createdAt.getTime() - a.createdAt.getTime());
}
