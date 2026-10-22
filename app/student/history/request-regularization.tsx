"use client";

import { LoaderCircle, Send, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";

export function RequestRegularization({ recordId, label, retry }: { recordId: string; label: string; retry: boolean }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (open) dialog.current?.showModal(); }, [open]);

  async function submit() {
    if (saving || reason.trim().length < 10) return;
    setSaving(true);
    setError(null);
    try {
      const response = await fetch("/api/v1/regularization-requests", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ recordId, reason }),
      });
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
      <Button variant="secondary" onClick={() => setOpen(true)}>
        <Send size={15} /> {retry ? "Request again" : "Request regularization"}
      </Button>
      {open ? (
        <dialog ref={dialog} className="review-dialog" aria-labelledby={`regularize-${recordId}`} onCancel={(event) => { event.preventDefault(); if (!saving) setOpen(false); }}>
          <form className="form-grid" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
            <div className="surface-header">
              <h2 id={`regularize-${recordId}`}>Regularize attendance</h2>
              <Button type="button" size="icon" variant="ghost" aria-label="Close" title="Close" disabled={saving} onClick={() => setOpen(false)}><X size={18} /></Button>
            </div>
            <p>{label}</p>
            <p className="record-note">{retry ? "This is your last request for this session. " : ""}Your teacher will see your reason and can mark you present.</p>
            <div className="field">
              <label htmlFor={`regularize-reason-${recordId}`}>Why were you present but not marked?</label>
              <textarea className="input" id={`regularize-reason-${recordId}`} autoFocus value={reason} onChange={(event) => setReason(event.target.value)} minLength={10} maxLength={500} required placeholder="For example: I was in class but my phone battery died before I could check in." />
              <small>{reason.trim().length}/500 characters, at least 10</small>
            </div>
            {error ? <p className="form-error" role="alert">{error}</p> : null}
            <Button type="submit" disabled={saving || reason.trim().length < 10}>{saving ? <LoaderCircle className="spin" size={17} /> : <Send size={17} />} Send to teacher</Button>
          </form>
        </dialog>
      ) : null}
    </>
  );
}
