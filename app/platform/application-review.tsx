"use client";

import { Check, Copy, LoaderCircle } from "lucide-react";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/confirm-dialog";

export function ApplicationReview({ id, emailReady }: { id: string; emailReady: boolean }) {
  const router = useRouter();
  const confirm = useConfirm();
  const [decision, setDecision] = useState("approve");
  const [reason, setReason] = useState("");
  const [sendEmail, setSendEmail] = useState(emailReady);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  async function review() {
    if (!await confirm(decision === "approve"
      ? { title: "Approve this college?", message: "The college is created and its first administrator gets a private invitation link.", confirmLabel: "Approve college" }
      : { title: "Reject this college?", message: "The application is closed and the applicant is told it was not approved.", confirmLabel: "Reject application", tone: "danger" })) return;
    setPending(true); setError(null);
    try {
      const response = await fetch(`/api/v1/institution-applications/${id}/review`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ decision, reason, sendEmail }) });
      const body = await response.json() as { error?: string; invitation?: { inviteUrl: string } };
      if (!response.ok) throw new Error(body.error ?? "Application could not be reviewed.");
      if (body.invitation) setInviteUrl(body.invitation.inviteUrl);
      router.refresh();
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Connection lost."); }
    finally { setPending(false); }
  }
  return <div className="form-grid"><div className="field"><label htmlFor={`decision-${id}`}>Decision</label><select className="select" id={`decision-${id}`} value={decision} onChange={(event) => setDecision(event.target.value)}><option value="approve">Approve</option><option value="reject">Reject</option></select></div><div className="field"><label htmlFor={`reason-${id}`}>Verification reason</label><textarea className="input" id={`reason-${id}`} value={reason} minLength={5} maxLength={500} onChange={(event) => setReason(event.target.value)} required /></div><label className="field"><span><input type="checkbox" checked={sendEmail} disabled={!emailReady || pending} onChange={(event) => setSendEmail(event.target.checked)} /> Email decision and first-admin invitation</span></label><Button disabled={pending || reason.trim().length < 5} onClick={review}>{pending ? <LoaderCircle className="spin" size={17} /> : <Check size={17} />} Save decision</Button>{error ? <p role="alert" className="form-error">{error}</p> : null}{inviteUrl ? <div className="form-grid"><input className="input" aria-label="Private first-admin invitation" readOnly value={inviteUrl} /><Button variant="secondary" onClick={() => void navigator.clipboard.writeText(inviteUrl).catch(() => setError("Clipboard unavailable. Select the private link to copy it."))}><Copy size={17} /> Copy private link</Button></div> : null}</div>;
}