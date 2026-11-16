"use client";

import { Check, LoaderCircle, PencilLine, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/toast";

export type PendingCorrection = { id: string; studentName: string; rollNumber: string; label: string; currentValue: string | null; requestedValue: string; note: string | null; applies: boolean; createdAt: string };

const dateText = (iso: string) => new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short" }).format(new Date(iso));

// Students' requests to correct their details, oldest first. Name, roll and enrollment numbers are applied on approval;
// anything else is fixed in college setup and then marked done. Declining can carry a note back to the student.
export function CorrectionRequests({ requests }: { requests: PendingCorrection[] }) {
  return (
    <section className="surface correction-requests" aria-labelledby="correction-requests-title">
      <div className="surface-header">
        <h2 id="correction-requests-title"><PencilLine size={18} aria-hidden /> Correction requests · {requests.length}</h2>
        <span className="record-note">Check each against your college records</span>
      </div>
      <ul className="correction-review-list">
        {requests.map((request) => <CorrectionRow key={request.id} request={request} />)}
      </ul>
    </section>
  );
}

function CorrectionRow({ request }: { request: PendingCorrection }) {
  const router = useRouter();
  const { show } = useToast();
  const [busy, setBusy] = useState<"approve" | "decline" | null>(null);
  const [declining, setDeclining] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function decide(action: "approve" | "decline") {
    setBusy(action);
    setError(null);
    try {
      const response = await fetch(`/api/v1/profile-corrections/${request.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ action, note: action === "decline" ? note : undefined }) });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof body.error === "string" ? body.error : "That didn't save. Try again.");
      show(action === "decline" ? `Declined. ${request.studentName} will see your note.` : request.applies ? `${request.label} corrected for ${request.studentName}.` : `Marked done for ${request.studentName}.`);
      router.refresh();
    } catch (decideError) {
      setError(decideError instanceof Error ? decideError.message : "That didn't save. Try again.");
      setBusy(null);
    }
  }

  return (
    <li className="correction-review">
      <div className="correction-review-who">
        <strong>{request.studentName}</strong>
        <span>{request.rollNumber} · asked {dateText(request.createdAt)}</span>
      </div>
      <div className="correction-review-change">
        <span className="correction-field-label">{request.label}</span>
        <span className="correction-diff">
          {request.currentValue ? <s>{request.currentValue}</s> : null}
          <b>{request.requestedValue}</b>
        </span>
        {request.note ? <span className="correction-student-note">“{request.note}”</span> : null}
      </div>
      <div className="correction-review-actions">
        {declining ? (
          <div className="correction-decline">
            <input className="input" value={note} onChange={(event) => setNote(event.target.value)} maxLength={300} placeholder="Why not? (shown to the student)" aria-label="Reason for declining" />
            <Button type="button" variant="danger" onClick={() => void decide("decline")} disabled={busy !== null}>{busy === "decline" ? <LoaderCircle className="spin" size={16} aria-hidden /> : null} Decline</Button>
            <Button type="button" variant="ghost" onClick={() => setDeclining(false)} disabled={busy !== null}>Back</Button>
          </div>
        ) : (
          <>
            <Button type="button" onClick={() => void decide("approve")} disabled={busy !== null}>{busy === "approve" ? <LoaderCircle className="spin" size={16} aria-hidden /> : <Check size={16} aria-hidden />} {request.applies ? "Approve & apply" : "Mark as done"}</Button>
            <Button type="button" variant="secondary" onClick={() => setDeclining(true)} disabled={busy !== null}><X size={16} aria-hidden /> Decline</Button>
          </>
        )}
        {error ? <p className="form-error" role="alert">{error}</p> : null}
      </div>
    </li>
  );
}
