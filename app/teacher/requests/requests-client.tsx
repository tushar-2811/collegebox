"use client";

import { Check, LoaderCircle, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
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

// One card per student request (one subject, possibly several sessions); the teacher decides each session.
export function PendingRequests({ requests }: { requests: TeacherRegularizationRow[] }) {
  return (
    <div className="request-list">
      <p className="record-note">Approving a class marks the student present and tags it as regularized.</p>
      {groupRequests(requests).map((group) => <RequestCard key={group.id} group={group} />)}
    </div>
  );
}

function RequestCard({ group }: { group: RequestGroup }) {
  const router = useRouter();
  const toast = useToast();
  const dialog = useRef<HTMLDialogElement>(null);
  const first = group.items[0];
  const [selected, setSelected] = useState<Set<string>>(new Set(group.items.map((item) => item.id)));
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState<"approve" | "reject" | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (rejecting) dialog.current?.showModal(); }, [rejecting]);

  function toggle(id: string, on: boolean) {
    const next = new Set(selected);
    if (on) next.add(id);
    else next.delete(id);
    setSelected(next);
  }

  async function decide(action: "approve" | "reject") {
    if (saving || !selected.size) return;
    setSaving(action);
    setError(null);
    try {
      const ids = [...selected];
      const response = await fetch("/api/v1/regularization-requests/decide", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(action === "approve" ? { approve: ids } : { reject: ids, note }),
      });
      const body = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) throw new Error(body?.error ?? "The decision could not be saved.");
      setRejecting(false);
      setNote("");
      toast.show(`${ids.length} ${ids.length === 1 ? "class" : "classes"} ${action === "approve" ? "approved and marked present" : "declined"}.`);
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The decision could not be saved.");
    } finally {
      setSaving(null);
    }
  }

  const count = selected.size;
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
        <Button onClick={() => void decide("approve")} disabled={saving !== null || !count}>{saving === "approve" ? <LoaderCircle className="spin" size={17} /> : <Check size={17} />} Approve {countLabel}</Button>
        <Button variant="secondary" onClick={() => setRejecting(true)} disabled={saving !== null || !count}><X size={17} /> Reject {countLabel}</Button>
      </div>
      {rejecting ? (
        <dialog ref={dialog} className="review-dialog" aria-labelledby={`reject-${group.id}`} onCancel={(event) => { event.preventDefault(); if (!saving) setRejecting(false); }}>
          <form className="form-grid" onSubmit={(event) => { event.preventDefault(); void decide("reject"); }}>
            <div className="surface-header">
              <h2 id={`reject-${group.id}`}>Reject {count} {count === 1 ? "session" : "sessions"} for {first.studentName}</h2>
              <Button type="button" size="icon" variant="ghost" aria-label="Close" title="Close" disabled={saving !== null} onClick={() => setRejecting(false)}><X size={18} /></Button>
            </div>
            <p className="record-note">{first.attempt > 1 ? "This is the student's last request for these sessions." : "The student can send one more request for these sessions after this."}</p>
            <div className="field">
              <label htmlFor={`reject-note-${group.id}`}>Reason shown to the student</label>
              <textarea className="input" id={`reject-note-${group.id}`} autoFocus value={note} onChange={(event) => setNote(event.target.value)} minLength={2} maxLength={200} required />
            </div>
            <Button type="submit" variant="danger" disabled={saving !== null || note.trim().length < 2}>{saving === "reject" ? <LoaderCircle className="spin" size={17} /> : <X size={17} />} Reject</Button>
          </form>
        </dialog>
      ) : null}
    </article>
  );
}
