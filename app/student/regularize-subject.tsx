"use client";

import { LoaderCircle, Send, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { RequestableAbsence } from "@/lib/data/student-report";

// One request for any or all absences of one subject and class type.
export function RegularizeSubject({ subject, absences }: { subject: string; absences: RequestableAbsence[] }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set(absences.map((absence) => absence.recordId)));
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (open) dialog.current?.showModal(); }, [open]);

  function toggle(recordId: string, on: boolean) {
    const next = new Set(selected);
    if (on) next.add(recordId);
    else next.delete(recordId);
    setSelected(next);
  }

  async function submit() {
    if (saving || !selected.size || reason.trim().length < 10) return;
    setSaving(true);
    setError(null);
    try {
      const response = await fetch("/api/v1/regularization-requests", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ recordIds: [...selected], reason }) });
      const body = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) throw new Error(body?.error ?? "The request could not be sent.");
      setOpen(false);
      setReason("");
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The request could not be sent.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <Button variant="secondary" onClick={() => { setSelected(new Set(absences.map((absence) => absence.recordId))); setOpen(true); }}><Send size={15} /> Regularize ({absences.length})</Button>
      {open ? (
        <dialog ref={dialog} className="review-dialog" aria-labelledby="regularize-subject-title" onCancel={(event) => { event.preventDefault(); if (!saving) setOpen(false); }}>
          <form className="form-grid" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
            <div className="surface-header">
              <h2 id="regularize-subject-title">Regularize {subject}</h2>
              <Button type="button" size="icon" variant="ghost" aria-label="Close" title="Close" disabled={saving} onClick={() => setOpen(false)}><X size={18} /></Button>
            </div>
            <p className="record-note">Choose the classes you attended but were marked absent. Your teacher reviews each one.</p>
            <fieldset className="session-checks regularize-list">
              <legend className="visually-hidden">Absent classes</legend>
              <label className="checkbox-row"><input type="checkbox" checked={selected.size === absences.length} onChange={(event) => setSelected(event.target.checked ? new Set(absences.map((absence) => absence.recordId)) : new Set())} /> <strong>All {absences.length} classes</strong></label>
              {absences.map((absence) => (
                <label key={absence.recordId} className="checkbox-row session-check"><input type="checkbox" checked={selected.has(absence.recordId)} onChange={(event) => toggle(absence.recordId, event.target.checked)} /> {absence.date}{absence.retry ? " · last request" : ""}</label>
              ))}
            </fieldset>
            <div className="field">
              <label htmlFor="regularize-subject-reason">Why were you present but not marked?</label>
              <textarea className="input" id="regularize-subject-reason" value={reason} onChange={(event) => setReason(event.target.value)} minLength={10} maxLength={500} required placeholder="For example: I attended these classes, but my phone could not get location." />
              <small>{reason.trim().length}/500 characters, at least 10</small>
            </div>
            {error ? <p className="form-error" role="alert">{error}</p> : null}
            <Button type="submit" disabled={saving || !selected.size || reason.trim().length < 10}>{saving ? <LoaderCircle className="spin" size={17} /> : <Send size={17} />} Send request for {selected.size} {selected.size === 1 ? "class" : "classes"}</Button>
          </form>
        </dialog>
      ) : null}
    </>
  );
}
