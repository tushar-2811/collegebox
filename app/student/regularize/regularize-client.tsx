"use client";

import { CalendarSearch, LoaderCircle, Send, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { KindChip } from "@/components/kind-chip";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import type { ClassStatus, StudentClass } from "@/lib/data/student-classes";

const MAX_SELECTED = 60;
const statusChip: Record<ClassStatus, { label: string; tone: string }> = {
  PRESENT: { label: "Present", tone: "success" },
  REGULARIZED: { label: "Regularized", tone: "success" },
  AWAITING_REVIEW: { label: "Awaiting teacher review", tone: "info" },
  ABSENT: { label: "Absent", tone: "danger" },
  REQUEST_PENDING: { label: "Request pending", tone: "warning" },
  NO_ATTEMPTS_LEFT: { label: "Declined twice", tone: "neutral" },
};
const subjectKey = (item: StudentClass) => `${item.subject}|${item.sessionType}`;
const subjectLabel = (item: StudentClass) => `${item.subject} · ${item.sessionType === "LAB" ? "Lab" : "Lecture"}`;
const dayHeading = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

// Find classes by date or subject, tick the absences that were really attended (across days and subjects), give one
// reason, and send. The server turns the selection into one request per subject so each teacher reviews their own.
export function RegularizeClient({ classes, firstDate, lastDate, initialSubject }: { classes: StudentClass[]; firstDate: string | null; lastDate: string | null; initialSubject?: string }) {
  const router = useRouter();
  const toast = useToast();
  const dialog = useRef<HTMLDialogElement>(null);
  const [date, setDate] = useState("");
  const [subject, setSubject] = useState(initialSubject && classes.some((item) => subjectKey(item) === initialSubject) ? initialSubject : "");
  const [onlyAbsences, setOnlyAbsences] = useState(true);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirming, setConfirming] = useState(false);
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (confirming) dialog.current?.showModal(); }, [confirming]);

  const subjects = useMemo(() => [...new Map(classes.map((item) => [subjectKey(item), subjectLabel(item)])).entries()].sort((first, second) => first[1].localeCompare(second[1])), [classes]);
  // A chosen date shows everything held that day; otherwise the list defaults to absences that can still be claimed.
  const showAll = Boolean(date) || !onlyAbsences;
  const visible = classes.filter((item) => (!date || item.date === date) && (!subject || subjectKey(item) === subject) && (showAll || item.requestable));
  const days = [...new Map(visible.map((item) => [item.date, visible.filter((other) => other.date === item.date)])).entries()];
  const chosen = classes.filter((item) => selected.has(item.recordId));
  const chosenBySubject = [...new Map(chosen.map((item) => [subjectKey(item), { label: subjectLabel(item), count: chosen.filter((other) => subjectKey(other) === subjectKey(item)).length }])).values()];
  const requestableCount = classes.filter((item) => item.requestable).length;

  function setMany(items: StudentClass[], on: boolean) {
    const next = new Set(selected);
    for (const item of items) { if (on) { if (next.size < MAX_SELECTED) next.add(item.recordId); } else next.delete(item.recordId); }
    setSelected(next);
  }

  async function send() {
    if (saving || !chosen.length || reason.trim().length < 10) return;
    setSaving(true); setError(null);
    try {
      const response = await fetch("/api/v1/regularization-requests", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ recordIds: chosen.map((item) => item.recordId), reason, splitBySubject: true }) });
      const body = (await response.json().catch(() => null)) as { error?: string; groups?: { subject: string; sessionType: string; requested: number }[] } | null;
      if (!response.ok) throw new Error(body?.error ?? "The request could not be sent.");
      const groups = body?.groups ?? [];
      toast.show(`${groups.length} ${groups.length === 1 ? "request" : "requests"} sent: ${groups.map((group) => `${group.subject} ${group.sessionType === "LAB" ? "Lab" : "Lecture"} (${group.requested})`).join(", ")}. Each teacher reviews their own subject.`, { duration: 8000, action: { label: "Track", onClick: () => router.push("/student/regularize?tab=status") } });
      setSelected(new Set()); setReason(""); setConfirming(false);
      router.refresh();
    } catch (failure) { setError(failure instanceof Error ? failure.message : "The request could not be sent."); }
    finally { setSaving(false); }
  }

  return (
    <>
      <section className="surface">
        <div className="surface-body form-grid">
          <div className="regularize-filters">
            <div className="field">
              <label htmlFor="regularizeDate">Date</label>
              <div className="date-with-clear">
                <input className="input" id="regularizeDate" type="date" value={date} min={firstDate ?? undefined} max={lastDate ?? undefined} disabled={!classes.length} onChange={(event) => setDate(event.target.value)} />
                {date ? <Button type="button" size="icon" variant="ghost" aria-label="Show all dates" title="Show all dates" onClick={() => setDate("")}><X size={17} /></Button> : null}
              </div>
            </div>
            <div className="field">
              <label htmlFor="regularizeSubject">Subject</label>
              <select className="select" id="regularizeSubject" value={subject} onChange={(event) => setSubject(event.target.value)}>
                <option value="">All subjects</option>
                {subjects.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select>
            </div>
          </div>
          {!date ? <label className="checkbox-row"><input type="checkbox" checked={onlyAbsences} onChange={(event) => setOnlyAbsences(event.target.checked)} /> Only absences I can regularize ({requestableCount})</label> : <p className="record-note">Showing every class held on {dayHeading(date)}{subject ? " for this subject" : ""}.</p>}
        </div>
      </section>

      {days.length ? days.map(([day, items]) => {
        const claimable = items.filter((item) => item.requestable);
        const allTicked = claimable.length > 0 && claimable.every((item) => selected.has(item.recordId));
        return (
          <section className="surface regularize-day" key={day}>
            <div className="surface-header">
              <h2>{dayHeading(day)} <span className="record-subtitle">· {items.length} {items.length === 1 ? "class" : "classes"}</span></h2>
              {claimable.length ? <label className="checkbox-row"><input type="checkbox" checked={allTicked} onChange={(event) => setMany(claimable, event.target.checked)} /> Select all absences</label> : null}
            </div>
            <ul className="regularize-list">
              {items.map((item) => {
                const chip = statusChip[item.status];
                return (
                  <li key={item.recordId} className={item.requestable ? "claimable" : undefined}>
                    <label className="regularize-item">
                      {item.requestable ? <input type="checkbox" checked={selected.has(item.recordId)} disabled={!selected.has(item.recordId) && selected.size >= MAX_SELECTED} onChange={(event) => setMany([item], event.target.checked)} aria-label={`Select ${item.subject} at ${item.time}`} /> : <span className="checkbox-spacer" aria-hidden />}
                      <span className="regularize-time">{item.time}</span>
                      <span className="regularize-main">
                        <span className="regularize-title"><strong>{item.subject}{item.code ? ` (${item.code})` : ""}</strong><KindChip sessionType={item.sessionType} labGroupName={item.labGroupName} /></span>
                        <span className="record-subtitle">{item.teacher}{item.lastAttempt ? " · last request" : ""}{item.declinedNote ? ` · Declined: ${item.declinedNote}` : ""}</span>
                      </span>
                      <span className={`status-chip ${chip.tone}`}>{chip.label}</span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      }) : (
        <section className="surface"><div className="surface-body empty-state"><div><span className="empty-state-icon"><CalendarSearch size={26} /></span><h3>{!classes.length ? "No classes yet this semester" : date ? "No classes on this day" : "Nothing to regularize"}</h3><p>{!classes.length ? "Classes appear here once your teachers close attendance." : date ? "Pick another date, or clear the date to see all classes." : "You have no absences that can still be regularized. Untick the filter to see every class."}</p></div></div></section>
      )}

      {chosen.length ? (
        <div className="action-dock" role="region" aria-label="Selected classes">
          <span className="action-dock-info">
            <strong>{chosen.length} selected</strong>
            {chosenBySubject.length > 1 || chosen.length >= MAX_SELECTED ? <span>{[chosenBySubject.length > 1 ? `${chosenBySubject.length} subjects` : null, chosen.length >= MAX_SELECTED ? `limit ${MAX_SELECTED}` : null].filter(Boolean).join(" · ")}</span> : null}
          </span>
          <Button variant="ghost" className="action-dock-quiet" onClick={() => setSelected(new Set())}>Clear</Button>
          <Button  onClick={() => { setError(null); setConfirming(true); }}><Send size={16} /> Request<span className="action-dock-wide"> regularization</span></Button>
        </div>
      ) : null}

      {confirming ? (
        <dialog ref={dialog} className="review-dialog" aria-labelledby="regularize-confirm-title" onCancel={(event) => { event.preventDefault(); if (!saving) setConfirming(false); }}>
          <form className="form-grid" onSubmit={(event) => { event.preventDefault(); void send(); }}>
            <div className="surface-header">
              <h2 id="regularize-confirm-title">Request {chosen.length} {chosen.length === 1 ? "class" : "classes"}</h2>
              <Button type="button" size="icon" variant="ghost" aria-label="Close" title="Close" disabled={saving} onClick={() => setConfirming(false)}><X size={18} /></Button>
            </div>
            <ul className="advance-results">{chosenBySubject.map((group) => <li key={group.label}><strong>{group.label}</strong> · {group.count} {group.count === 1 ? "class" : "classes"}</li>)}</ul>
            {chosenBySubject.length > 1 ? <p className="record-note">This sends {chosenBySubject.length} requests, one per subject, so each teacher reviews their own classes.</p> : null}
            <div className="field">
              <label htmlFor="regularizeReason">Why were you present but not marked?</label>
              <textarea className="input" id="regularizeReason" value={reason} onChange={(event) => setReason(event.target.value)} minLength={10} maxLength={500} required autoFocus placeholder="For example: I attended these classes, but my phone could not get location." />
              <small>{reason.trim().length}/500 characters, at least 10</small>
            </div>
            {error ? <p className="form-error" role="alert">{error}</p> : null}
            <Button type="submit" disabled={saving || reason.trim().length < 10}>{saving ? <LoaderCircle className="spin" size={17} /> : <Send size={17} />} Send {chosenBySubject.length > 1 ? `${chosenBySubject.length} requests` : "request"}</Button>
          </form>
        </dialog>
      ) : null}
    </>
  );
}
