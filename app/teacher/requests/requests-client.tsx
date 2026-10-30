"use client";

import { Check, CheckCheck, LoaderCircle, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { KindChip } from "@/components/kind-chip";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import type { TeacherRegularizationRow } from "@/lib/data/regularization";

type RequestGroup = { id: string; items: TeacherRegularizationRow[] };

function groupRequests(requests: TeacherRegularizationRow[]): RequestGroup[] {
  const groups = new Map<string, TeacherRegularizationRow[]>();
  for (const request of requests) groups.set(request.groupId, [...(groups.get(request.groupId) ?? []), request]);
  return [...groups.entries()].map(([id, items]) => ({ id, items }));
}

// Word joiners stop "2023–27" breaking after the dash on narrow screens.
const keepTogether = (label: string) => label.replace(/[–-]/g, "\u2060$&\u2060");

// How long an approval can be undone before it is saved, and the most decisions the API takes per call.
const UNDO_MS = 6000;
const BATCH = 60;

// One card per student request (one subject, possibly several sessions); the teacher decides each session. Approving
// hides the classes at once and saves them after a few seconds, so a wrong tap can be undone from the toast.
export function PendingRequests({ requests }: { requests: TeacherRegularizationRow[] }) {
  const router = useRouter();
  const toast = useToast();
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const queued = useRef(new Map<number, { ids: string[]; timer: number }>());
  const queueSeq = useRef(1);
  const groups = groupRequests(requests).map((group) => ({ ...group, items: group.items.filter((item) => !hidden.has(item.id)) })).filter((group) => group.items.length);

  const show = useCallback((ids: string[]) => setHidden((current) => { const next = new Set(current); for (const id of ids) next.delete(id); return next; }), []);

  const commit = useCallback(async (key: number, leaving = false) => {
    const item = queued.current.get(key);
    if (!item) return;
    queued.current.delete(key);
    window.clearTimeout(item.timer);
    try {
      for (let start = 0; start < item.ids.length; start += BATCH) {
        // keepalive lets the request finish if the teacher is leaving the page.
        const response = await fetch("/api/v1/regularization-requests/decide", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ approve: item.ids.slice(start, start + BATCH) }), keepalive: leaving });
        if (!response.ok) {
          const body = (await response.json().catch(() => null)) as { error?: string } | null;
          throw new Error(body?.error ?? "The approval could not be saved.");
        }
      }
    } catch (caught) {
      if (leaving) return;
      show(item.ids);
      toast.show(caught instanceof Error ? caught.message : "The approval could not be saved.", { tone: "error" });
    }
    if (!leaving) router.refresh();
  }, [router, show, toast]);

  const approve = useCallback((ids: string[], message: string) => {
    if (!ids.length) return;
    setHidden((current) => new Set([...current, ...ids]));
    const key = queueSeq.current++;
    queued.current.set(key, { ids, timer: window.setTimeout(() => void commit(key), UNDO_MS) });
    toast.show(message, { duration: UNDO_MS, action: { label: "Undo", onClick: () => {
      const item = queued.current.get(key);
      if (!item) return;
      window.clearTimeout(item.timer);
      queued.current.delete(key);
      show(item.ids);
    } } });
  }, [commit, show, toast]);

  // Save anything still in its Undo window if the teacher leaves.
  useEffect(() => {
    const pending = queued.current;
    const flush = () => { for (const key of [...pending.keys()]) void commit(key, true); };
    window.addEventListener("pagehide", flush);
    return () => { window.removeEventListener("pagehide", flush); flush(); };
  }, [commit]);

  if (!groups.length) {
    return (
      <div className="empty-state">
        <div>
          <span className="empty-state-icon"><CheckCheck size={26} /></span>
          <h3>All caught up</h3>
          <p>New regularization requests from your students will appear here.</p>
        </div>
      </div>
    );
  }
  const everything = groups.flatMap((group) => group.items.map((item) => item.id));
  return (
    <div className="request-list">
      <div className="request-list-top">
        <p className="record-note">Approving a class marks the student present and tags it as regularized. You can undo for a few seconds.</p>
        {groups.length > 1 ? <Button variant="secondary" onClick={() => approve(everything, `${groups.length} requests approved (${everything.length} ${everything.length === 1 ? "class" : "classes"}).`)}><CheckCheck size={17} /> Approve all {groups.length}</Button> : null}
      </div>
      {groups.map((group) => <RequestCard key={group.id} group={group} onApprove={approve} />)}
    </div>
  );
}

function RequestCard({ group, onApprove }: { group: RequestGroup; onApprove: (ids: string[], message: string) => void }) {
  const router = useRouter();
  const toast = useToast();
  const dialog = useRef<HTMLDialogElement>(null);
  const first = group.items[0];
  const [selected, setSelected] = useState<Set<string>>(new Set(group.items.map((item) => item.id)));
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (rejecting) dialog.current?.showModal(); }, [rejecting]);
  // Ticked classes that are still on the card (an undone approval brings its classes back unticked otherwise).
  const chosen = group.items.filter((item) => selected.has(item.id)).map((item) => item.id);

  function toggle(id: string, on: boolean) {
    const next = new Set(selected);
    if (on) next.add(id);
    else next.delete(id);
    setSelected(next);
  }

  function approve() {
    if (!chosen.length) return;
    onApprove(chosen, `${first.studentName}: ${chosen.length} ${chosen.length === 1 ? "class" : "classes"} approved.`);
  }

  async function reject() {
    if (saving || !chosen.length) return;
    setSaving(true);
    setError(null);
    try {
      const response = await fetch("/api/v1/regularization-requests/decide", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ reject: chosen, note }),
      });
      const body = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) throw new Error(body?.error ?? "The decision could not be saved.");
      setRejecting(false);
      setNote("");
      toast.show(`${chosen.length} ${chosen.length === 1 ? "class" : "classes"} declined.`);
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The decision could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  const count = chosen.length;
  const countLabel = count === group.items.length && count > 1 ? "all" : count;
  return (
    <article className="request-card">
      <header>
        <div>
          <div className="record-title">{first.studentName}{first.rollNumber ? ` · ${first.rollNumber}` : ""}</div>
          <div className="record-subtitle">{[first.subjectName, first.className, first.programName, keepTogether(first.batchLabel)].filter(Boolean).join(" · ")} <KindChip sessionType={first.sessionType} labGroupName={first.labGroupName} /></div>
        </div>
        <div className="record-subtitle">Requested {first.requestedAt}</div>
      </header>
      <p className="request-reason">{first.reason}</p>
      {first.attempt > 1 ? <p className="record-note">Second request. You declined the first one: {first.previousRejection ?? "no note"}</p> : null}
      <fieldset className="session-checks">
        <legend className="visually-hidden">Sessions in this request</legend>
        {group.items.length > 1 ? <label className="checkbox-row"><input type="checkbox" checked={count === group.items.length} onChange={(event) => setSelected(event.target.checked ? new Set(group.items.map((item) => item.id)) : new Set())} /> <strong>All {group.items.length} sessions</strong></label> : null}
        {group.items.map((item) => (
          <label key={item.id} className="checkbox-row session-check"><input type="checkbox" checked={selected.has(item.id)} onChange={(event) => toggle(item.id, event.target.checked)} /> {item.sessionDate}</label>
        ))}
      </fieldset>
      {error ? <p className="form-error" role="alert">{error}</p> : null}
      <div className="request-actions">
        <Button onClick={approve} disabled={saving || !count}><Check size={17} /> Approve {countLabel}</Button>
        <Button variant="secondary" onClick={() => setRejecting(true)} disabled={saving || !count}><X size={17} /> Reject {countLabel}</Button>
      </div>
      {rejecting ? (
        <dialog ref={dialog} className="review-dialog" aria-labelledby={`reject-${group.id}`} onCancel={(event) => { event.preventDefault(); if (!saving) setRejecting(false); }}>
          <form className="form-grid" onSubmit={(event) => { event.preventDefault(); void reject(); }}>
            <div className="surface-header">
              <h2 id={`reject-${group.id}`}>Reject {count} {count === 1 ? "session" : "sessions"} for {first.studentName}</h2>
              <Button type="button" size="icon" variant="ghost" aria-label="Close" title="Close" disabled={saving} onClick={() => setRejecting(false)}><X size={18} /></Button>
            </div>
            <p className="record-note">{first.attempt > 1 ? "This is the student's last request for these sessions." : "The student can send one more request for these sessions after this."}</p>
            <div className="field">
              <label htmlFor={`reject-note-${group.id}`}>Reason shown to the student</label>
              <textarea className="input" id={`reject-note-${group.id}`} autoFocus value={note} onChange={(event) => setNote(event.target.value)} minLength={2} maxLength={200} required />
            </div>
            <Button type="submit" variant="danger" disabled={saving || note.trim().length < 2}>{saving ? <LoaderCircle className="spin" size={17} /> : <X size={17} />} Reject</Button>
          </form>
        </dialog>
      ) : null}
    </article>
  );
}
