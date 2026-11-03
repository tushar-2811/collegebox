"use client";

import {
  BellRing,
  ClipboardCheck,
  UserX,
  Check,
  CheckCheck,
  Maximize2,
  Pencil,
  Search,
  X,
  Clock3,
  Copy,
  ListChecks,
  MapPin,
  Smartphone,
  Trash2,
  LoaderCircle,
  QrCode,
  StopCircle,
  UserCheck,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useToast } from "@/components/toast";
import { useConfirm } from "@/components/confirm-dialog";
import { QRCodeSVG } from "qrcode.react";
import { ProductShell } from "@/components/product-shell";
import { SkeletonContent } from "@/components/page-skeleton";
import { Button, ButtonLink } from "@/components/ui/button";
import { ExcelDownloadButton } from "@/components/excel-download-button";
import { KindChip } from "@/components/kind-chip";
import { StatusChip } from "@/components/ui/status-chip";
import type { AttendanceStatus } from "@/lib/domain/types";

type SessionData = {
  id: string;
  requireCode: boolean;
  program: string;
  batch: string;
  term: string;
  domain: string;
  className: string;
  classCode: string;
  subject: string | null;
  sessionType: "LECTURE" | "LAB";
  labGroupName: string | null;
  teacher: string;
  code: string;
  state: "OPEN" | "CLOSED" | "CANCELLED";
  closedAt?: string;
  openedAt: string;
  closesAt: string;
  // Manual attendance: no check-ins; the teacher marks each student present or absent.
  manual: boolean;
  manualReason: string | null;
};
type RosterFilter = "all" | "review" | "absent" | "present";
// How long a quick mark can be undone before it is saved.
const UNDO_MS = 6000;
type MarkStatus = "PRESENT_MANUAL" | "ABSENT";
const isPresentStatus = (status: AttendanceStatus) => status === "PRESENT_VERIFIED" || status === "PRESENT_MANUAL";
const canQuickMark = (status: AttendanceStatus) => status === "PRESENT_UNVERIFIED" || status === "NOT_MARKED" || status === "ABSENT";

type RosterRow = {
  id: string;
  name: string;
  rollNumber: string;
  avatar: string;
  status: AttendanceStatus;
  checkedInAt?: string;
  distanceMetres?: number;
  reason?: string;
  regularized?: boolean;
  sharedWith?: string[];
};

export function SessionClient({
  role = "teacher",
  id,
  shellUser,
}: {
  role?: "teacher" | "admin";
  id: string;
  shellUser: { name: string; detail: string; initials: string };
}) {
  const [session, setSession] = useState<SessionData | null>(null);
  const [roster, setRoster] = useState<RosterRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [origin, setOrigin] = useState("");
  const [now, setNow] = useState(0);
  const [review, setReview] = useState<RosterRow | null>(null);
  const [reviewStatus, setReviewStatus] = useState<"PRESENT_MANUAL" | "ABSENT">("PRESENT_MANUAL");
  const [reviewReason, setReviewReason] = useState("");
  const [saving, setSaving] = useState(false);
  // Server-computed: own session in the batch's current semester (or administrator).
  const [canEdit, setCanEdit] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (review) dialog.current?.showModal(); }, [review]);
  const toast = useToast();
  const [filter, setFilter] = useState<RosterFilter>("all");
  const [query, setQuery] = useState("");
  const [projecting, setProjecting] = useState(false);
  const [lookingAt, setLookingAt] = useState<RosterRow | null>(null);
  // Quick marks waiting out their Undo window, shown on the roster straight away.
  const [overrides, setOverrides] = useState<Record<string, AttendanceStatus>>({});
  const queued = useRef(new Map<number, { ids: string[]; status: MarkStatus; timer: number }>());
  const queueSeq = useRef(1);
  const open = useRef(true);
  const [remindedUntil, setRemindedUntil] = useState(0);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  // Within a day of starting, a session started by mistake can be deleted.
  const [canDelete, setCanDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const confirm = useConfirm();
  // The check-ins being reviewed one at a time (record ids, fixed when the review starts).
  const [reviewQueue, setReviewQueue] = useState<string[] | null>(null);
  const router = useRouter();

  const load = useCallback(async () => {
    const response = await fetch(`/api/v1/sessions/${id}`, {
      cache: "no-store",
    });
    const body = (await response.json().catch(() => null)) as {
      error?: string;
      session?: SessionData;
      roster?: RosterRow[];
      canEdit?: boolean;
      canDelete?: boolean;
    } | null;
    if (!response.ok || !body?.session) {
      setError(body?.error ?? "Session could not be loaded.");
      return;
    }
    setSession(body.session);
    open.current = body.session.state === "OPEN";
    setRoster(body.roster ?? []);
    setCanEdit(Boolean(body.canEdit));
    setCanDelete(Boolean(body.canDelete));
    setError(null);
  }, [id]);

  useEffect(() => {
    const initialize = window.setTimeout(() => {
      setOrigin(window.location.origin);
      setNow(Date.now());
      void load();
    }, 0);
    // Every 3 seconds while attendance is open and the page is on screen; a closed session only changes when the
    // teacher edits it, which reloads anyway.
    const poll = window.setInterval(() => {
      if (document.visibilityState === "visible" && open.current) void load();
    }, 3000);
    const onVisible = () => { if (document.visibilityState === "visible" && open.current) void load(); };
    document.addEventListener("visibilitychange", onVisible);
    const clock = window.setInterval(() => setNow(Date.now()), 1000);
    return () => {
      window.clearTimeout(initialize);
      window.clearInterval(poll);
      window.clearInterval(clock);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [load]);

  const shown = useMemo(() => roster.map((row) => (overrides[row.id] ? { ...row, status: overrides[row.id] } : row)), [roster, overrides]);
  const counts = useMemo(
    () => ({
      present: shown.filter((row) => isPresentStatus(row.status)).length,
      review: shown.filter((row) => row.status === "PRESENT_UNVERIFIED").length,
      waiting: shown.filter((row) => row.status === "NOT_MARKED").length,
      notPresent: shown.filter((row) => row.status === "NOT_MARKED" || row.status === "ABSENT").length,
      absent: shown.filter((row) => row.status === "ABSENT").length,
    }),
    [shown],
  );
  const search = query.trim().toLowerCase();
  const visible = shown.filter((row) =>
    (filter === "all" || (filter === "review" && row.status === "PRESENT_UNVERIFIED") || (filter === "absent" && (row.status === "NOT_MARKED" || row.status === "ABSENT")) || (filter === "present" && isPresentStatus(row.status))) &&
    (!search || row.name.toLowerCase().includes(search) || row.rollNumber.toLowerCase().includes(search)));
  // Same-phone check-ins are left out of "Approve all" so the teacher looks at them first.
  const approvable = shown.filter((row) => row.status === "PRESENT_UNVERIFIED" && !row.sharedWith?.length);
  const sharedInReview = counts.review - approvable.length;
  // Manual attendance while it's open: the roster gets tick boxes and Present / Absent for the ticked students.
  const selecting = Boolean(session?.manual && session.state === "OPEN" && canEdit);

  const commit = useCallback(async (key: number, leaving = false) => {
    const item = queued.current.get(key);
    if (!item) return;
    queued.current.delete(key);
    window.clearTimeout(item.timer);
    try {
      // keepalive lets the request finish if the teacher is leaving the page.
      const response = await fetch(`/api/v1/sessions/${id}/mark-present`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ recordIds: item.ids, status: item.status }), keepalive: leaving });
      if (!response.ok && !leaving) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        setError(body?.error ?? "Attendance could not be updated.");
      }
    } catch {
      if (!leaving) setError("Connection lost. Refresh the roster before retrying.");
    }
    if (leaving) return;
    await load();
    setOverrides((current) => { const next = { ...current }; for (const recordId of item.ids) delete next[recordId]; return next; });
  }, [id, load]);

  function undo(key: number) {
    const item = queued.current.get(key);
    if (!item) return false;
    window.clearTimeout(item.timer);
    queued.current.delete(key);
    setOverrides((current) => { const next = { ...current }; for (const recordId of item.ids) delete next[recordId]; return next; });
    return true;
  }

  function mark(ids: string[], status: MarkStatus, message: string) {
    if (!ids.length) return undefined;
    setOverrides((current) => ({ ...current, ...Object.fromEntries(ids.map((recordId) => [recordId, status as AttendanceStatus])) }));
    const key = queueSeq.current++;
    queued.current.set(key, { ids, status, timer: window.setTimeout(() => void commit(key), UNDO_MS) });
    toast.show(message, { duration: UNDO_MS, action: { label: "Undo", onClick: () => undo(key) } });
    return key;
  }
  const markPresent = (ids: string[], message: string) => mark(ids, "PRESENT_MANUAL", message);
  const students = (count: number) => `${count} ${count === 1 ? "student" : "students"}`;
  // Manual attendance: tick students (or all of them) and mark them present or absent in one go.
  function markSelected(status: MarkStatus) {
    const ids = shown.filter((row) => selected.has(row.id) && row.status !== status).map((row) => row.id);
    setSelected(new Set());
    if (!ids.length) { toast.show(`Already marked ${status === "ABSENT" ? "absent" : "present"}.`, { tone: "info" }); return; }
    mark(ids, status, `${students(ids.length)} marked ${status === "ABSENT" ? "absent" : "present"}.`);
  }

  // Save anything still in its Undo window if the teacher leaves.
  useEffect(() => {
    const pending = queued.current;
    const flush = () => { for (const key of [...pending.keys()]) void commit(key, true); };
    window.addEventListener("pagehide", flush);
    return () => { window.removeEventListener("pagehide", flush); flush(); };
  }, [commit]);
  const secondsLeft = session
    ? Math.max(
        0,
        Math.ceil((new Date(session.closesAt).getTime() - now) / 1000),
      )
    : 0;
  const timeLeft = `${String(Math.floor(secondsLeft / 60)).padStart(2, "0")}:${String(secondsLeft % 60).padStart(2, "0")}`;

  async function updateRecord(recordId: string, reason: string) {
    if (saving || reason.trim().length < 2) return;
    setSaving(true);
    try {
    const response = await fetch(`/api/v1/attendance-records/${recordId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ status: reviewStatus, reason }),
    });
    if (!response.ok) {
      const body = (await response.json().catch(() => null)) as {
        error?: string;
      } | null;
      setError(body?.error ?? "Record could not be updated.");
      return;
    }
    setReview(null);
    toast.show(`${review?.name ?? "Student"} marked ${reviewStatus === "ABSENT" ? "absent" : "present"}.`);
    await load();
    } catch { setError("Connection lost. Refresh the roster before retrying."); }
    finally { setSaving(false); }
  }

  async function setRequireCode(value: boolean) {
    const response = await fetch(`/api/v1/sessions/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "requireCode", value }) });
    if (!response.ok) {
      const body = (await response.json().catch(() => null)) as { error?: string } | null;
      setError(body?.error ?? "The setting could not be changed.");
      return;
    }
    toast.show(value ? "Students must now type the code." : "Students can check in from their home screen again.");
    await load();
  }

  async function remind() {
    setRemindedUntil(Date.now() + 120_000);
    try {
      const response = await fetch(`/api/v1/sessions/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "remind" }) });
      const body = (await response.json().catch(() => null)) as { error?: string; sent?: number; retryAfterSeconds?: number } | null;
      if (body?.retryAfterSeconds) setRemindedUntil(Date.now() + body.retryAfterSeconds * 1000);
      if (!response.ok) {
        if (response.status !== 429) setRemindedUntil(0);
        toast.show(body?.error ?? "The reminder could not be sent.", { tone: "error" });
        return;
      }
      const sent = body?.sent ?? 0;
      toast.show(sent ? `Reminder sent to ${sent} ${sent === 1 ? "phone" : "phones"}.` : "None of the waiting students have notifications on.", { tone: sent ? "success" : "info" });
    } catch {
      setRemindedUntil(0);
      toast.show("Connection lost. Try the reminder again.", { tone: "error" });
    }
  }

  async function deleteSession() {
    if (!session) return;
    const marked = counts.present + counts.review;
    const when = new Date(session.openedAt).toLocaleString("en-IN", { weekday: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
    const ok = await confirm({
      title: "Delete this session?",
      tone: "danger",
      confirmLabel: "Delete session",
      cancelLabel: "Keep it",
      message: <><p>{session.className}{session.subject ? ` · ${session.subject}` : ""}, started {when}.</p><p>It disappears from all {roster.length} students&apos; records and reports{marked ? `, including the ${marked} who checked in or were marked` : ""}. This can&apos;t be undone.</p></>,
    });
    if (!ok) return;
    setDeleting(true);
    // Marks still in their Undo window would only fail once the session is gone.
    for (const item of queued.current.values()) window.clearTimeout(item.timer);
    queued.current.clear();
    const response = await fetch(`/api/v1/sessions/${id}`, { method: "DELETE" }).catch(() => null);
    const body = (await response?.json().catch(() => null)) as { error?: string } | null;
    if (!response?.ok) {
      setDeleting(false);
      toast.show(body?.error ?? "The session could not be deleted. Try again.", { tone: "error" });
      return;
    }
    open.current = false;
    toast.show("Session deleted. It won't count in anyone's attendance.");
    router.replace(role === "admin" ? "/admin" : "/teacher");
  }

  // The doubtful check-ins, same-phone ones first, reviewed one at a time.
  function startReview() {
    const waiting = shown.filter((row) => row.status === "PRESENT_UNVERIFIED");
    setReviewQueue([...waiting.filter((row) => row.sharedWith?.length), ...waiting.filter((row) => !row.sharedWith?.length)].map((row) => row.id));
  }

  async function closeSession() {
    // Save marks still in their Undo window first: absences can't be recorded once attendance is closed.
    await Promise.all([...queued.current.keys()].map((key) => commit(key)));
    const response = await fetch(`/api/v1/sessions/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "close" }),
    });
    if (!response.ok) {
      const body = (await response.json().catch(() => null)) as {
        error?: string;
      } | null;
      setError(body?.error ?? "Session could not be closed.");
      return;
    }
    setProjecting(false);
    toast.show("Attendance closed and saved.");
    await load();
  }

  return (
    <ProductShell
      role={role}
      context={
        session
          ? `${session.state === "OPEN" ? "Live" : "Closed"} · ${session.className}`
          : "Attendance session"
      }
      user={shellUser}
    >
      {!session && !error ? <SkeletonContent variant="session" /> : !session ? (
        <section className="surface empty-state">
          <div>
            <h3>Session unavailable</h3>
            <p>{error}</p>
            <ButtonLink href="/teacher/sessions">
              Back to sessions
            </ButtonLink>
          </div>
        </section>
      ) : (
        <>
          <div className="page-heading">
            <div>
              <span className="eyebrow">
                {session.state === "OPEN"
                  ? session.manual ? "Manual attendance is open" : "Attendance is open"
                  : "Session complete"}
              </span>
              <h1>{session.className}</h1>
              <p className="session-subject">{session.subject ? `${session.subject} ` : ""}<KindChip sessionType={session.sessionType} labGroupName={session.labGroupName} /></p>
              <p>
                {/* The class name is the heading; the program and department are the same for all of a teacher's classes. */}
                {[
                  session.classCode !== session.className ? session.classCode : null,
                  session.batch,
                  session.term,
                  new Date(session.openedAt).toLocaleString("en-IN", {
                    dateStyle: "medium",
                    timeStyle: "short",
                    timeZone: "Asia/Kolkata",
                  }),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </div>
            <div className="page-actions">
              {session.state === "OPEN" && !session.manual ? (
                <Button variant="secondary" className="dock-duplicate" onClick={() => setProjecting(true)}>
                  <Maximize2 size={18} /> Project code
                </Button>
              ) : null}
              {session.state === "OPEN" ? (
                <Button variant="danger" className="dock-duplicate" onClick={closeSession}>
                  <StopCircle size={18} /> Close attendance
                </Button>
              ) : (
                <ButtonLink href={`/reports?sessionId=${id}`}>
                  Open report
                </ButtonLink>
              )}
              <ExcelDownloadButton href={`/api/v1/exports/attendance?format=xlsx&view=summary&sessionId=${id}`}>Excel summary</ExcelDownloadButton>
            </div>
          </div>
          {error ? (
            <div className="info-panel danger" role="alert">
              <h3>Could not update session</h3>
              <p>{error}</p>
            </div>
          ) : null}
          {session.manual ? (
            <section className="manual-banner">
              <span className="manual-banner-icon" aria-hidden><ClipboardCheck size={22} /></span>
              <div>
                <h2>Manual attendance</h2>
                <p>Students don&apos;t check in for this class. Mark each one present or absent below; anyone left unmarked is recorded absent when you close.</p>
                {session.manualReason ? <p className="manual-banner-reason">Reason: {session.manualReason}</p> : null}
              </div>
              <div className="session-clock">
                <Clock3 size={20} />
                <strong>{session.state === "OPEN" ? timeLeft : "Closed"}</strong>
                <span>{session.state === "OPEN" ? "remaining" : "record saved"}</span>
              </div>
            </section>
          ) : <section className="session-banner">
            <div className="qr-wrap">
              {origin ? (
                <QRCodeSVG
                  value={`${origin}/student/check-in?code=${session.code}`}
                  size={124}
                  bgColor="#ffffff"
                  fgColor="#162033"
                  aria-label="Session check-in QR code"
                />
              ) : (
                <QrCode size={90} />
              )}
            </div>
            <div>
              <span className="mono-type code-label">Session code</span>
              <div className="session-code">{session.code}</div>
              <p>
                {session.state === "OPEN"
                  ? session.requireCode ? "Students must scan this QR or type the code." : "Students can check in from their home screen, scan this QR, or enter the code."
                  : "This code is no longer accepting check-ins."}
              </p>
              {session.state === "OPEN" && canEdit ? <label className="checkbox-row require-code-toggle"><input type="checkbox" checked={session.requireCode} onChange={(event) => void setRequireCode(event.target.checked)} /> Students must type the code</label> : null}
            </div>
            <div className="session-clock">
              <Clock3 size={20} />
              <strong>{session.state === "OPEN" ? timeLeft : "Closed"}</strong>
              <span>
                {session.state === "OPEN" ? "remaining" : "record saved"}
              </span>
            </div>
          </section>}
          <LiveCount manual={session.manual} open={session.state === "OPEN"} present={counts.present} review={counts.review} absent={counts.absent} waiting={session.state === "OPEN" || session.manual ? counts.waiting : counts.notPresent} total={roster.length} canRemind={canEdit && session.state === "OPEN" && counts.waiting > 0 && !session.manual} reminding={remindedUntil > now} onRemind={() => void remind()} />
          <section className="surface">
            <div className="surface-header roster-header">
              <h2>Class roster · {roster.length} students</h2>
              <div className="request-actions">
                {canEdit && counts.review ? <Button onClick={startReview}><ListChecks size={17} /> Review {counts.review} one by one</Button> : null}
                {canEdit && approvable.length ? <Button variant="secondary" onClick={() => markPresent(approvable.map((row) => row.id), `${approvable.length} ${approvable.length === 1 ? "student" : "students"} approved.`)}><CheckCheck size={17} /> Approve {approvable.length} in review</Button> : null}
                {session.manual ? null : <Button
                  variant="ghost"
                  onClick={() => { void navigator.clipboard.writeText(session.code).then(() => toast.show("Session code copied."), () => toast.show("Copy failed. Read the code from the screen.", { tone: "error" })); }}
                >
                  <Copy size={17} /> Copy code
                </Button>}
              </div>
            </div>
            {roster.length ? (
              <div className="roster-toolbar">
                <div className="roster-search"><Search size={16} aria-hidden /><input className="input" type="search" aria-label="Search by name or roll number" placeholder="Search name or roll" value={query} onChange={(event) => setQuery(event.target.value)} /></div>
                <div className="date-filter-chips" role="group" aria-label="Show students">
                  {([["all", `All ${shown.length}`], ["review", `Needs review ${counts.review}`], ["absent", `Not present ${counts.notPresent}`], ["present", `Present ${counts.present}`]] as const).filter(([key]) => !(session.manual && key === "review")).map(([key, label]) => (
                    <button key={key} type="button" className={`filter-chip${filter === key ? " active" : ""}`} aria-pressed={filter === key} onClick={() => setFilter(key)}>{label}</button>
                  ))}
                </div>
                {selecting ? <label className="checkbox-row roster-select-all"><input type="checkbox" checked={visible.length > 0 && visible.every((row) => selected.has(row.id))} onChange={(event) => setSelected(event.target.checked ? new Set([...selected, ...visible.map((row) => row.id)]) : new Set([...selected].filter((rowId) => !visible.some((row) => row.id === rowId))))} /> Select all {visible.length === shown.length ? "" : "shown "}({visible.length})</label> : null}
                {canEdit && sharedInReview > 0 ? <p className="record-note">{sharedInReview} same-phone {sharedInReview === 1 ? "check-in is" : "check-ins are"} left out of Approve all. Check {sharedInReview === 1 ? "it" : "them"} one by one.</p> : null}
              </div>
            ) : null}
            {roster.length === 0 ? (
              <div className="empty-state">
                <div>
                  <h3>No enrolled students</h3>
                  <p>
                    Add approved student enrollments to this class before the
                    next session.
                  </p>
                </div>
              </div>
            ) : (
              <div className="roster-list">
                {visible.length === 0 ? <p className="surface-body record-note">No students match. Choose another filter or clear the search.</p> : null}
                {visible.map((student) => (
                  <div className={selecting ? "roster-row selectable" : "roster-row"} key={student.id}>
                    {selecting ? <input type="checkbox" className="roster-check" aria-label={`Select ${student.name}`} checked={selected.has(student.id)} onChange={(event) => { const next = new Set(selected); if (event.target.checked) next.add(student.id); else next.delete(student.id); setSelected(next); }} /> : null}
                    <span className="avatar">{student.avatar}</span>
                    <div className="roster-info">
                      <button type="button" className="roster-name" onClick={() => setLookingAt(student)} aria-label={`Quick look at ${student.name}`}><strong>{student.name}</strong></button>
                      <span>
                        {student.rollNumber}
                        {student.distanceMetres != null
                          ? ` · ${Math.round(student.distanceMetres)} m away`
                          : ""}
                        {student.sharedWith?.length ? <span className="shared-device-note"> · Same phone as {student.sharedWith.join(", ")}</span> : null}
                      </span>
                    </div>
                    <div className="record-status">
                      <StatusChip status={student.status} />
                      {student.regularized ? <StatusChip status="REGULARIZED" compact /> : null}
                    </div>
                    <div className="roster-actions">{canEdit && canQuickMark(student.status) ? <Button size="icon" variant="secondary" aria-label={`Mark ${student.name} present`} title={`Mark ${student.name} present`} onClick={() => markPresent([student.id], `${student.name} marked present.`)}><Check size={17} /></Button> : null}{selecting && student.status !== "ABSENT" ? <Button size="icon" variant="secondary" aria-label={`Mark ${student.name} absent`} title={`Mark ${student.name} absent`} onClick={() => mark([student.id], "ABSENT", `${student.name} marked absent.`)}><UserX size={17} /></Button> : null}<Button size="icon" variant="secondary" aria-label={`Review ${student.name}`} title={`Review ${student.name}`} disabled={!canEdit} onClick={() => { setReview(student); setReviewReason(""); setReviewStatus("PRESENT_MANUAL"); }}><Pencil size={17} /></Button></div>
                  </div>
                ))}
              </div>
            )}
          </section>
          {canEdit && canDelete ? (
            <section className="session-delete">
              <p><strong>Started this by mistake?</strong> Wrong class, subject or a test run: delete it and it won&apos;t count in anyone&apos;s attendance.</p>
              <Button variant="secondary" className="session-delete-button" disabled={deleting} onClick={() => void deleteSession()}>{deleting ? <LoaderCircle className="spin" size={17} /> : <Trash2 size={17} />} Delete session</Button>
            </section>
          ) : null}
          {selecting && selected.size ? (
            <div className="action-dock manual-dock" role="region" aria-label="Mark selected students">
              <span className="action-dock-info"><strong>{selected.size} selected</strong><span className="action-dock-quiet-text"><button type="button" className="link-button" onClick={() => setSelected(new Set())}>Clear</button></span></span>
              <Button variant="secondary" onClick={() => markSelected("ABSENT")}><UserX size={16} /> Absent</Button>
              <Button onClick={() => markSelected("PRESENT_MANUAL")}><Check size={16} /> Present</Button>
            </div>
          ) : session.state === "OPEN" && session.manual ? (
            <div className="action-dock session-dock" role="region" aria-label="Session actions">
              <span className="action-dock-info"><strong>{counts.present + counts.absent} / {roster.length} marked</strong><span>{timeLeft} left</span></span>
              <Button variant="danger" onClick={closeSession}><StopCircle size={16} /> Close</Button>
            </div>
          ) : session.state === "OPEN" ? (
            <div className="action-dock session-dock" role="region" aria-label="Session actions">
              <span className="action-dock-info"><strong><span className="live-dot" aria-hidden /> {counts.present + counts.review} / {roster.length} in</strong><span>{timeLeft} left</span></span>
              <Button variant="secondary" onClick={() => setProjecting(true)}><Maximize2 size={16} /> Project</Button>
              <Button variant="danger" onClick={closeSession}><StopCircle size={16} /> Close</Button>
            </div>
          ) : null}
          {reviewQueue ? <ReviewQueue sessionId={id} queue={reviewQueue} rows={shown} open={session.state === "OPEN"} onDecide={(row, status) => mark([row.id], status, `${row.name} marked ${status === "ABSENT" ? "absent" : "present"}.`)} onUndo={undo} onClose={() => setReviewQueue(null)} /> : null}
          {lookingAt ? <StudentQuickLook sessionId={id} student={lookingAt} onClose={() => setLookingAt(null)} /> : null}
          {projecting && session.state === "OPEN" ? <ProjectorView session={session} origin={origin} timeLeft={timeLeft} checkedIn={counts.present + counts.review} total={roster.length} onClose={() => setProjecting(false)} /> : null}
          {review ? <dialog ref={dialog} className="review-dialog" aria-labelledby="review-title" onCancel={(event) => { event.preventDefault(); if (!saving) setReview(null); }}><form className="form-grid" onSubmit={(event) => { event.preventDefault(); void updateRecord(review.id, reviewReason); }}><div className="surface-header"><h2 id="review-title">Review {review.name}</h2><Button type="button" size="icon" variant="ghost" aria-label="Close review" title="Close review" disabled={saving} onClick={() => setReview(null)}><X size={18} /></Button></div><div className="field"><label htmlFor="review-status">Attendance result</label><select className="select" id="review-status" value={reviewStatus} onChange={(event) => setReviewStatus(event.target.value as "PRESENT_MANUAL" | "ABSENT")}><option value="PRESENT_MANUAL">Present - manually verified</option><option value="ABSENT">Absent</option></select></div><div className="field"><label htmlFor="review-reason">Reason</label><textarea className="input" id="review-reason" autoFocus value={reviewReason} onChange={(event) => setReviewReason(event.target.value)} minLength={2} maxLength={200} required /></div><Button type="submit" disabled={saving || reviewReason.trim().length < 2}>{saving ? <LoaderCircle className="spin" size={17} /> : <UserCheck size={17} />} Save decision</Button></form></dialog> : null}
        </>
      )}
    </ProductShell>
  );
}

// The live check-in count: a big "28 / 60" with a bar split into verified and to-review, updated every few seconds,
// and a button that reminds students who haven't checked in (by notification, for those who turned it on).
function LiveCount({ manual = false, open, present, review, absent = 0, waiting, total, canRemind, reminding, onRemind }: { manual?: boolean; open: boolean; present: number; review: number; absent?: number; waiting: number; total: number; canRemind: boolean; reminding: boolean; onRemind: () => void }) {
  const share = (count: number) => (total ? `${(count / total) * 100}%` : "0%");
  if (manual) {
    return (
      <section className="live-count" aria-label="Attendance marked">
        <div className="live-count-top">
          <div>
            <span className="live-count-label">{open ? "Marked present" : "Final count"}</span>
            <p className="live-count-number" aria-live="polite"><strong>{present}</strong><span> / {total}</span></p>
          </div>
        </div>
        <div className="live-count-bar" aria-hidden><span className="verified" style={{ width: share(present) }} /><span className="absent" style={{ width: share(absent) }} /></div>
        <ul className="live-count-legend">
          <li><span className="swatch verified" aria-hidden />{present} present</li>
          <li><span className="swatch absent" aria-hidden />{absent} absent</li>
          {open ? <li><span className="swatch" aria-hidden />{waiting} not marked yet</li> : null}
        </ul>
      </section>
    );
  }
  return (
    <section className="live-count" aria-label="Check-in count">
      <div className="live-count-top">
        <div>
          <span className="live-count-label">{open ? <><span className="live-dot" aria-hidden /> Checked in</> : "Final count"}</span>
          <p className="live-count-number" aria-live="polite"><strong>{present + review}</strong><span> / {total}</span></p>
        </div>
        {canRemind ? <Button variant="secondary" onClick={onRemind} disabled={reminding}><BellRing size={17} /> {reminding ? "Reminder sent" : `Remind ${waiting}`}</Button> : null}
      </div>
      <div className="live-count-bar" aria-hidden><span className="verified" style={{ width: share(present) }} /><span className="review" style={{ width: share(review) }} /></div>
      <ul className="live-count-legend">
        <li><span className="swatch verified" aria-hidden />{present} present</li>
        <li><span className="swatch review" aria-hidden />{review} to review</li>
        <li><span className="swatch" aria-hidden />{waiting} {open ? "waiting" : "absent"}</li>
      </ul>
    </section>
  );
}

// The check-in QR and code, full screen and large enough to read from the back of the room, with the countdown and a
// live check-in count. Escape or the close button returns to the roster.
function ProjectorView({ session, origin, timeLeft, checkedIn, total, onClose }: { session: SessionData; origin: string; timeLeft: string; checkedIn: number; total: number; onClose: () => void }) {
  const view = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = view.current;
    element?.requestFullscreen?.().catch(() => undefined);
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    };
  }, [onClose]);
  return (
    <div className="projector-view" ref={view} role="dialog" aria-modal="true" aria-label="Projected check-in code">
      <Button className="projector-close" variant="secondary" onClick={onClose}><X size={18} /> Close</Button>
      <p className="projector-class">{[session.className, session.subject, session.sessionType === "LAB" ? (session.labGroupName ? `Lab · ${session.labGroupName}` : "Lab") : "Lecture"].filter(Boolean).join(" · ")}</p>
      <div className="projector-body">
        <div className="projector-qr">{origin ? <QRCodeSVG value={`${origin}/student/check-in?code=${session.code}`} size={512} bgColor="#ffffff" fgColor="#162033" style={{ width: "100%", height: "100%" }} aria-label="Session check-in QR code" /> : <QrCode size={160} />}</div>
        <div className="projector-info">
          <span className="mono-type">Scan, or enter the code</span>
          <div className="projector-code">{session.code}</div>
          <div className="projector-stats"><span><Clock3 size={22} aria-hidden /> {timeLeft} left</span><span><UserCheck size={22} aria-hidden /> {checkedIn} / {total} checked in</span></div>
        </div>
      </div>
    </div>
  );
}

type QuickLook = { subject: string; sessionType: "LECTURE" | "LAB"; present: number; total: number; percentage: number | null; awaitingReview: number; minimumPercent: number; recent: { date: string; status: AttendanceStatus; regularized: boolean }[] };

// Tapping a student's name: their attendance in this subject this semester and their last five classes of it, to help
// decide on a doubtful check-in.
function StudentQuickLook({ sessionId, student, onClose }: { sessionId: string; student: RosterRow; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [data, setData] = useState<QuickLook | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    dialog.current?.showModal();
    let active = true;
    fetch(`/api/v1/sessions/${sessionId}/students/${student.id}`, { cache: "no-store" })
      .then(async (response) => {
        const body = (await response.json().catch(() => null)) as (QuickLook & { error?: string }) | null;
        if (!active) return;
        if (response.ok && body) setData(body); else setError(body?.error ?? "Could not load this student.");
      })
      .catch(() => { if (active) setError("Connection lost."); });
    return () => { active = false; };
  }, [sessionId, student.id]);
  return (
    <dialog ref={dialog} className="review-dialog quick-look" aria-labelledby="quick-look-title" onCancel={(event) => { event.preventDefault(); onClose(); }}>
      <div className="form-grid">
        <div className="surface-header">
          <h2 id="quick-look-title">{student.name}<span className="record-subtitle">{student.rollNumber}</span></h2>
          <Button type="button" size="icon" variant="ghost" aria-label="Close" title="Close" onClick={onClose}><X size={18} /></Button>
        </div>
        {error ? <p className="form-error" role="alert">{error}</p> : !data ? <div className="quick-look-skeleton" role="status" aria-label="Loading"><span className="skeleton skeleton-line" style={{ width: "60%" }} /><span className="skeleton skeleton-heading" style={{ width: "40%" }} /><span className="skeleton skeleton-line" style={{ width: "75%" }} />{[0, 1, 2].map((row) => <span key={row} className="skeleton skeleton-line" style={{ width: "100%" }} />)}</div> : (
          <>
            <div className="quick-look-summary">
              <span>{data.subject} · {data.sessionType === "LAB" ? "Lab" : "Lecture"} this semester</span>
              <strong className={data.percentage !== null && data.percentage < data.minimumPercent ? "low" : undefined}>{data.percentage === null ? "No classes yet" : `${data.percentage.toFixed(1)}%`}</strong>
              <span>{data.present} of {data.total} classes present{data.awaitingReview ? ` · ${data.awaitingReview} awaiting review` : ""}</span>
            </div>
            {data.recent.length ? (
              <>
                <h3 className="quick-look-heading">Last {data.recent.length} {data.recent.length === 1 ? "class" : "classes"}</h3>
                <ul className="quick-look-list">{data.recent.map((item) => <li key={item.date}><span>{item.date}</span><span className="record-status"><StatusChip status={item.status} compact />{item.regularized ? <StatusChip status="REGULARIZED" compact /> : null}</span></li>)}</ul>
              </>
            ) : <p className="record-note">No earlier classes of this subject yet.</p>}
          </>
        )}
      </div>
    </dialog>
  );
}

// Why a check-in is waiting for the teacher, in plain words.
function doubtReason(row: RosterRow) {
  if (row.sharedWith?.length) return { icon: <Smartphone size={18} />, text: `Checked in from the same phone as ${row.sharedWith.join(", ")}.`, warn: true };
  const distance = row.distanceMetres != null ? `about ${Math.round(row.distanceMetres)} m from you` : null;
  switch (row.reason) {
    case "OUTSIDE_THRESHOLD": return { icon: <MapPin size={18} />, text: distance ? `Their phone was ${distance}, outside the classroom range.` : "Their phone seemed to be outside the classroom.", warn: true };
    case "STUDENT_ACCURACY_LOW": return { icon: <MapPin size={18} />, text: `Their phone's location was too imprecise to check${distance ? ` (${distance})` : ""}. Common indoors.`, warn: false };
    case "TEACHER_ACCURACY_LOW": return { icon: <MapPin size={18} />, text: "Your classroom location was too imprecise to check against.", warn: false };
    case "STUDENT_LOCATION_UNAVAILABLE": return { icon: <MapPin size={18} />, text: "Their phone couldn't get a location.", warn: false };
    case "TEACHER_LOCATION_UNAVAILABLE": return { icon: <MapPin size={18} />, text: "Your classroom location wasn't captured, so nothing could be checked.", warn: false };
    default: return { icon: <MapPin size={18} />, text: distance ? `Their phone was ${distance}.` : "Their location couldn't be confirmed.", warn: false };
  }
}

// Doubtful check-ins one at a time: why it's doubtful, the student's record in this subject, and big Present / Absent
// buttons (keys P and A, S to skip). Each decision gets the usual Undo toast.
function ReviewQueue({ sessionId, queue, rows, open, onDecide, onUndo, onClose }: { sessionId: string; queue: string[]; rows: RosterRow[]; open: boolean; onDecide: (row: RosterRow, status: MarkStatus) => number | undefined; onUndo: (key: number) => boolean; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [index, setIndex] = useState(0);
  const [decided, setDecided] = useState(0);
  const [history, setHistory] = useState<Record<string, QuickLook | "error">>({});
  // The last decision, while it can still be undone (the page's Undo toasts are behind this dialog).
  const [last, setLast] = useState<{ key: number; index: number; name: string } | null>(null);
  const toast = useToast();
  useEffect(() => { dialog.current?.showModal(); }, []);
  const byId = useMemo(() => new Map(rows.map((row) => [row.id, row])), [rows]);
  const row = index < queue.length ? byId.get(queue[index]) : undefined;
  const current = row ? history[row.id] : undefined;

  // The current student's history, and the next one's ahead of time.
  useEffect(() => {
    for (const recordId of queue.slice(index, index + 2)) {
      if (history[recordId]) continue;
      fetch(`/api/v1/sessions/${sessionId}/students/${recordId}`, { cache: "no-store" })
        .then(async (response) => { const body = (await response.json().catch(() => null)) as QuickLook | null; setHistory((all) => ({ ...all, [recordId]: response.ok && body ? body : "error" })); })
        .catch(() => setHistory((all) => ({ ...all, [recordId]: "error" })));
    }
  }, [history, index, queue, sessionId]);

  const decide = useCallback((status: MarkStatus | null) => {
    if (!row) return;
    if (status) {
      const key = onDecide(row, status);
      setDecided((count) => count + 1);
      setLast(key === undefined ? null : { key, index, name: row.name });
    } else setLast(null);
    setIndex((value) => value + 1);
  }, [index, onDecide, row]);

  function undoLast() {
    if (!last) return;
    if (onUndo(last.key)) { setIndex(last.index); setDecided((count) => count - 1); }
    else toast.show(`${last.name}'s mark is already saved. Change it from the roster.`, { tone: "info" });
    setLast(null);
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || !row) return;
      const key = event.key.toLowerCase();
      if (key === "p") decide("PRESENT_MANUAL");
      else if (key === "a") decide("ABSENT");
      else if (key === "s") decide(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [decide, row]);

  const doubt = row ? doubtReason(row) : null;
  return (
    <dialog ref={dialog} className="review-dialog review-queue" aria-labelledby="review-queue-title" onCancel={(event) => { event.preventDefault(); onClose(); }}>
      <div className="surface-header">
        <h2 id="review-queue-title">{row ? `Check-in ${index + 1} of ${queue.length}` : "Review done"}</h2>
        <Button size="icon" variant="ghost" aria-label="Close review" title="Close review" onClick={onClose}><X size={18} /></Button>
      </div>
      <div className="review-queue-progress" aria-hidden><span style={{ width: `${(Math.min(index, queue.length) / queue.length) * 100}%` }} /></div>
      {!row ? (
        <div className="review-queue-done">
          <span className="review-queue-done-icon" aria-hidden><CheckCheck size={28} /></span>
          <p><strong>{decided ? `${decided} ${decided === 1 ? "check-in" : "check-ins"} decided.` : "Nothing decided."}</strong>{queue.length - decided ? ` ${queue.length - decided} skipped: ${queue.length - decided === 1 ? "it stays" : "they stay"} in Needs review.` : ""}</p>
          <div className="request-actions">{last ? <Button variant="secondary" onClick={undoLast}>Undo {last.name}</Button> : null}<Button onClick={onClose}>Back to roster</Button></div>
        </div>
      ) : (
        <>
          <div className="review-queue-student">
            <span className="avatar">{row.avatar}</span>
            <div><strong>{row.name}</strong><span>{[row.rollNumber, row.checkedInAt ? `checked in ${row.checkedInAt}` : null].filter(Boolean).join(" · ")}</span></div>
          </div>
          {row.status !== "PRESENT_UNVERIFIED" ? <p className="record-note">Already decided: <StatusChip status={row.status} compact /></p> : null}
          {doubt ? <p className={doubt.warn ? "review-queue-reason warn" : "review-queue-reason"}><span aria-hidden>{doubt.icon}</span>{doubt.text}</p> : null}
          <div className="review-queue-history">
            {current === undefined ? <><span className="skeleton skeleton-line" style={{ width: "70%" }} /><span className="skeleton skeleton-line" style={{ width: "50%" }} /></> : current === "error" ? <p className="record-note">Their earlier attendance couldn&apos;t be loaded.</p> : (
              <>
                <p><strong className={current.percentage !== null && current.percentage < current.minimumPercent ? "low" : undefined}>{current.percentage === null ? "First class of this subject" : `${current.percentage.toFixed(0)}% in ${current.subject}`}</strong>{current.total ? <span> · present {current.present} of {current.total}</span> : null}</p>
                {current.recent.length ? <ul className="review-queue-recent" aria-label="Last classes">{current.recent.map((item) => <li key={item.date} title={item.date}><StatusChip status={item.status} compact /><span>{item.date.split(",")[1]?.trim() ?? item.date}</span></li>)}</ul> : null}
              </>
            )}
          </div>
          <div className="review-queue-actions">
            <Button variant="secondary" className="review-absent" onClick={() => decide("ABSENT")} disabled={row.status !== "PRESENT_UNVERIFIED"}><UserX size={20} /> Absent</Button>
            <Button className="review-present" onClick={() => decide("PRESENT_MANUAL")} disabled={row.status !== "PRESENT_UNVERIFIED"}><Check size={20} /> Present</Button>
          </div>
          <div className="review-queue-foot">
            <span className="request-actions"><button type="button" className="link-button" onClick={() => decide(null)}>Skip for now</button>{last ? <button type="button" className="link-button" onClick={undoLast}>Undo {last.name}</button> : null}</span>
            <span className="review-queue-keys" aria-hidden>Keys: P present · A absent · S skip</span>
          </div>
          {!open ? <p className="record-note">Attendance is closed: Present counts as your correction, and the student is told.</p> : null}
        </>
      )}
    </dialog>
  );
}
