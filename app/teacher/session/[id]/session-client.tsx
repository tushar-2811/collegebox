"use client";

import {
  Pencil,
  X,
  Clock3,
  Copy,
  LoaderCircle,
  MapPin,
  QrCode,
  StopCircle,
  UserCheck,
  Users,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { ProductShell } from "@/components/product-shell";
import { Button, ButtonLink } from "@/components/ui/button";
import { ExcelDownloadButton } from "@/components/excel-download-button";
import { KindChip } from "@/components/kind-chip";
import { StatusChip } from "@/components/ui/status-chip";
import type { AttendanceStatus } from "@/lib/domain/types";

type SessionData = {
  id: string;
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
};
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

  const load = useCallback(async () => {
    const response = await fetch(`/api/v1/sessions/${id}`, {
      cache: "no-store",
    });
    const body = (await response.json().catch(() => null)) as {
      error?: string;
      session?: SessionData;
      roster?: RosterRow[];
      canEdit?: boolean;
    } | null;
    if (!response.ok || !body?.session) {
      setError(body?.error ?? "Session could not be loaded.");
      return;
    }
    setSession(body.session);
    setRoster(body.roster ?? []);
    setCanEdit(Boolean(body.canEdit));
    setError(null);
  }, [id]);

  useEffect(() => {
    const initialize = window.setTimeout(() => {
      setOrigin(window.location.origin);
      setNow(Date.now());
      void load();
    }, 0);
    const poll = window.setInterval(() => {
      void load();
    }, 5000);
    const clock = window.setInterval(() => setNow(Date.now()), 1000);
    return () => {
      window.clearTimeout(initialize);
      window.clearInterval(poll);
      window.clearInterval(clock);
    };
  }, [load]);

  const counts = useMemo(
    () => ({
      present: roster.filter((row) => row.status === "PRESENT_VERIFIED" || row.status === "PRESENT_MANUAL").length,
      review: roster.filter((row) => row.status === "PRESENT_UNVERIFIED")
        .length,
      waiting: roster.filter((row) => row.status === "NOT_MARKED").length,
    }),
    [roster],
  );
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
    await load();
    } catch { setError("Connection lost. Refresh the roster before retrying."); }
    finally { setSaving(false); }
  }

  async function closeSession() {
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
      {!session ? (
        <section className="surface empty-state">
          <div>
            {error ? (
              <>
                <h3>Session unavailable</h3>
                <p>{error}</p>
                <ButtonLink href="/teacher/sessions">
                  Back to sessions
                </ButtonLink>
              </>
            ) : (
              <>
                <LoaderCircle className="spin" size={28} />
                <h3>Loading session…</h3>
              </>
            )}
          </div>
        </section>
      ) : (
        <>
          <div className="page-heading">
            <div>
              <span className="eyebrow">
                {session.state === "OPEN"
                  ? "Attendance is open"
                  : "Session complete"}
              </span>
              <h1>{session.className}</h1>
              <p className="session-subject">{session.subject ? `${session.subject} ` : ""}<KindChip sessionType={session.sessionType} labGroupName={session.labGroupName} /></p>
              <p>
                {[
                  session.classCode,
                  session.program,
                  session.batch,
                  session.term,
                  session.domain,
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
              {session.state === "OPEN" ? (
                <Button variant="danger" onClick={closeSession}>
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
          <section className="session-banner">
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
                  ? "Students can scan this QR or enter the code on their phone."
                  : "This code is no longer accepting check-ins."}
              </p>
            </div>
            <div className="session-clock">
              <Clock3 size={20} />
              <strong>{session.state === "OPEN" ? timeLeft : "Closed"}</strong>
              <span>
                {session.state === "OPEN" ? "remaining" : "record saved"}
              </span>
            </div>
          </section>
          <section className="metric-grid compact-metrics">
            <div className="metric-card mint">
              <div className="metric-label">
                Checked in <UserCheck size={18} />
              </div>
              <div className="metric-value">{counts.present}</div>
            </div>
            <div className="metric-card sun">
              <div className="metric-label">
                Review <MapPin size={18} />
              </div>
              <div className="metric-value">{counts.review}</div>
            </div>
            <div className="metric-card indigo">
              <div className="metric-label">
                Waiting <Users size={18} />
              </div>
              <div className="metric-value">{counts.waiting}</div>
            </div>
          </section>
          <section className="surface">
            <div className="surface-header">
              <h2>Class roster · {roster.length} students</h2>
              <Button
                variant="ghost"
                onClick={() => navigator.clipboard.writeText(session.code)}
              >
                <Copy size={17} /> Copy code
              </Button>
            </div>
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
                {roster.map((student) => (
                  <div className="roster-row" key={student.id}>
                    <span className="avatar">{student.avatar}</span>
                    <div className="roster-info">
                      <strong>{student.name}</strong>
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
                    <div className="roster-actions"><Button size="icon" variant="secondary" aria-label={`Review ${student.name}`} title={`Review ${student.name}`} disabled={!canEdit} onClick={() => { setReview(student); setReviewReason(""); setReviewStatus("PRESENT_MANUAL"); }}><Pencil size={17} /></Button></div>
                  </div>
                ))}
              </div>
            )}
          </section>
          {review ? <dialog ref={dialog} className="review-dialog" aria-labelledby="review-title" onCancel={(event) => { event.preventDefault(); if (!saving) setReview(null); }}><form className="form-grid" onSubmit={(event) => { event.preventDefault(); void updateRecord(review.id, reviewReason); }}><div className="surface-header"><h2 id="review-title">Review {review.name}</h2><Button type="button" size="icon" variant="ghost" aria-label="Close review" title="Close review" disabled={saving} onClick={() => setReview(null)}><X size={18} /></Button></div><div className="field"><label htmlFor="review-status">Attendance result</label><select className="select" id="review-status" value={reviewStatus} onChange={(event) => setReviewStatus(event.target.value as "PRESENT_MANUAL" | "ABSENT")}><option value="PRESENT_MANUAL">Present - manually verified</option><option value="ABSENT">Absent</option></select></div><div className="field"><label htmlFor="review-reason">Reason</label><textarea className="input" id="review-reason" autoFocus value={reviewReason} onChange={(event) => setReviewReason(event.target.value)} minLength={2} maxLength={200} required /></div><Button type="submit" disabled={saving || reviewReason.trim().length < 2}>{saving ? <LoaderCircle className="spin" size={17} /> : <UserCheck size={17} />} Save decision</Button></form></dialog> : null}
        </>
      )}
    </ProductShell>
  );
}
