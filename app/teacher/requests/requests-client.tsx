"use client";

import { Check, LoaderCircle, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { TeacherRegularizationRow } from "@/lib/data/regularization";

export function PendingRequests({ requests }: { requests: TeacherRegularizationRow[] }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [rejecting, setRejecting] = useState<TeacherRegularizationRow | null>(null);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (rejecting) dialog.current?.showModal(); }, [rejecting]);

  async function decide(request: TeacherRegularizationRow, decision: "approve" | "reject", reasonNote?: string) {
    if (saving) return;
    setSaving(request.id);
    setError(null);
    try {
      const response = await fetch(`/api/v1/regularization-requests/${request.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ decision, ...(reasonNote ? { note: reasonNote } : {}) }),
      });
      const body = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) throw new Error(body?.error ?? "The decision could not be saved.");
      setRejecting(null);
      setNote("");
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The decision could not be saved.");
    } finally {
      setSaving(null);
    }
  }

  return (
    <>
      {error ? <div className="info-panel danger" role="alert"><h3>Could not save the decision</h3><p>{error}</p></div> : null}
      <div className="request-list">
        {requests.map((request) => (
          <article className="request-card" key={request.id}>
            <header>
              <div>
                <div className="record-title">{request.studentName}{request.rollNumber ? ` · ${request.rollNumber}` : ""}</div>
                <div className="record-subtitle">{[request.subjectName, request.className, request.classCode !== request.className ? request.classCode : null, request.programName, request.batchLabel].filter(Boolean).join(" · ")}</div>
              </div>
              <div className="record-subtitle">Session {request.sessionDate}</div>
            </header>
            <p className="request-reason">{request.reason}</p>
            {request.attempt > 1 ? <p className="record-note">Second request. You declined the first one: {request.previousRejection ?? "no note"}</p> : null}
            <div className="request-actions">
              <Button onClick={() => void decide(request, "approve")} disabled={saving !== null}>
                {saving === request.id && !rejecting ? <LoaderCircle className="spin" size={17} /> : <Check size={17} />} Approve and mark present
              </Button>
              <Button variant="secondary" onClick={() => setRejecting(request)} disabled={saving !== null}>
                <X size={17} /> Reject
              </Button>
            </div>
            <div className="record-subtitle">Requested {request.requestedAt}</div>
          </article>
        ))}
      </div>
      {rejecting ? (
        <dialog ref={dialog} className="review-dialog" aria-labelledby="reject-title" onCancel={(event) => { event.preventDefault(); if (!saving) setRejecting(null); }}>
          <form className="form-grid" onSubmit={(event) => { event.preventDefault(); void decide(rejecting, "reject", note); }}>
            <div className="surface-header">
              <h2 id="reject-title">Reject {rejecting.studentName}&rsquo;s request</h2>
              <Button type="button" size="icon" variant="ghost" aria-label="Close" title="Close" disabled={saving !== null} onClick={() => setRejecting(null)}><X size={18} /></Button>
            </div>
            <p className="record-note">{rejecting.attempt > 1 ? "This is the student's last request for this session." : "The student can send one more request after this."}</p>
            <div className="field">
              <label htmlFor="reject-note">Reason shown to the student</label>
              <textarea className="input" id="reject-note" autoFocus value={note} onChange={(event) => setNote(event.target.value)} minLength={2} maxLength={200} required />
            </div>
            <Button type="submit" variant="danger" disabled={saving !== null || note.trim().length < 2}>{saving ? <LoaderCircle className="spin" size={17} /> : <X size={17} />} Reject request</Button>
          </form>
        </dialog>
      ) : null}
    </>
  );
}
