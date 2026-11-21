import type { getTeacherSessionList } from "@/lib/data/live";

type ListedSession = Awaited<ReturnType<typeof getTeacherSessionList>>["sessions"][number];

// One row of a teacher's session list, with only what the website shows (never the session's code, location or
// Bluetooth key).
export function sessionRow(session: ListedSession, timezone: string) {
  return {
    id: session._id.toString(),
    subject: session.subjectName ?? null,
    className: session.className,
    program: session.programName,
    batch: session.batchLabel,
    term: session.termName,
    sessionType: session.sessionType ?? "LECTURE",
    labGroupName: session.labGroupName ?? null,
    state: session.state,
    openedAt: session.openedAt.toISOString(),
    opened: session.openedAt.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: timezone }),
    manual: session.locationMode === "MANUAL",
    bluetooth: session.locationMode === "BLUETOOTH",
  };
}
