"use client";

import { Clock3, LoaderCircle, PencilLine, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/toast";
import { CORRECTION_FIELDS, correctionStatusLabel, type CorrectionField, type CorrectionStatus } from "@/lib/domain/profile-corrections";

export type MyCorrection = { id: string; label: string; requestedValue: string; status: CorrectionStatus; adminNote: string | null; createdAt: string };

const tone: Record<CorrectionStatus, string> = { PENDING: "warning", APPLIED: "success", RESOLVED: "success", DECLINED: "neutral" };
const dateText = (iso: string) => new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short" }).format(new Date(iso));

// "Something wrong?" on the student profile: a short form to ask the college admin to fix a detail, and the
// student's recent requests with what happened to each.
export function ProfileCorrections({ current, requests }: { current: Partial<Record<CorrectionField, string | null>>; requests: MyCorrection[] }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="surface profile-corrections" aria-labelledby="profile-corrections-title">
      <div className="surface-header">
        <h2 id="profile-corrections-title">Something wrong?</h2>
        <Button type="button" variant="secondary" onClick={() => setOpen(true)}><PencilLine size={16} aria-hidden /> Request a correction</Button>
      </div>
      <div className="surface-body">
        {requests.length ? (
          <ul className="correction-list">
            {requests.map((request) => (
              <li key={request.id} className="correction-item">
                <div>
                  <strong>{request.label}</strong>
                  <span className="correction-value">→ {request.requestedValue}</span>
                  {request.adminNote ? <span className="correction-admin-note">Admin: {request.adminNote}</span> : null}
                </div>
                <span className="correction-meta">
                  <span className={`status-chip ${tone[request.status]}`}>{request.status === "PENDING" ? <Clock3 size={13} aria-hidden /> : null}{correctionStatusLabel[request.status]}</span>
                  <span>{dateText(request.createdAt)}</span>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="record-note">Your details come from your college. If a name, roll number or class is wrong, ask your admin to fix it here.</p>
        )}
      </div>
      {open ? <CorrectionDialog current={current} onClose={() => setOpen(false)} /> : null}
    </section>
  );
}

function CorrectionDialog({ current, onClose }: { current: Partial<Record<CorrectionField, string | null>>; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const { show } = useToast();
  const [field, setField] = useState<CorrectionField>("fullName");
  const [value, setValue] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rule = CORRECTION_FIELDS[field];
  const currentValue = current[field];

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/v1/profile-corrections", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ field, value, note }) });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof body.error === "string" ? body.error : "That didn't send. Try again.");
      show("Sent to your college admin. You'll see the result here.");
      onClose();
      router.refresh();
    } catch (sendError) {
      setError(sendError instanceof Error ? sendError.message : "That didn't send. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog ref={dialog} className="correction-dialog" aria-labelledby="correction-dialog-title" onCancel={(event) => { event.preventDefault(); onClose(); }}>
      <form onSubmit={submit} className="form-grid">
        <div className="correction-dialog-head">
          <h2 id="correction-dialog-title">Request a correction</h2>
          <button type="button" className="sid-dialog-close" onClick={onClose} aria-label="Close"><X size={20} /></button>
        </div>
        <div className="field">
          <label htmlFor="correction-field">What&apos;s wrong?</label>
          <select id="correction-field" className="input" value={field} onChange={(event) => { setField(event.target.value as CorrectionField); setError(null); }}>
            {(Object.keys(CORRECTION_FIELDS) as CorrectionField[]).map((key) => <option key={key} value={key}>{CORRECTION_FIELDS[key].label}</option>)}
          </select>
          {currentValue ? <span className="correction-current">Now: <b>{currentValue}</b></span> : null}
        </div>
        <div className="field">
          <label htmlFor="correction-value">{field === "other" ? "What should be changed?" : "What it should be"}</label>
          <input id="correction-value" className="input" value={value} onChange={(event) => setValue(event.target.value)} maxLength={rule.max} required minLength={rule.min} autoComplete="off" />
        </div>
        <div className="field">
          <label htmlFor="correction-note">Note for your admin <span className="optional">(optional)</span></label>
          <textarea id="correction-note" className="input" rows={2} value={note} onChange={(event) => setNote(event.target.value)} maxLength={300} placeholder="For example: my roll number on the college ID card is …" />
        </div>
        <p className="correction-hint">{rule.applies ? "Once your admin approves it, it changes everywhere, including past attendance records." : "Your admin fixes this in the college setup, then marks it done here."}</p>
        {error ? <p className="form-error" role="alert">{error}</p> : null}
        <div className="correction-actions">
          <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={busy || value.trim().length < rule.min}>{busy ? <LoaderCircle className="spin" size={16} aria-hidden /> : null} Send to admin</Button>
        </div>
      </form>
    </dialog>
  );
}
