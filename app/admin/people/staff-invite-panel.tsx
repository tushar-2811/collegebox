"use client";

import { ChevronDown, Copy, Download, Link2, LoaderCircle, Mail, RotateCw, UserPlus, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { downloadWorkbook } from "./roster-file";
import { useConfirm } from "@/components/confirm-dialog";

type InviteRow = {
  id: string;
  email: string | null;
  role: "student" | "teacher" | "admin";
  status: "ACTIVE" | "ACCEPTED" | "REVOKED";
  isExpired: boolean;
  expiresAt: string;
  createdAt: string;
  deliveryStatus?: string;
  profileComplete?: boolean;
};

// How the invitation reached the person: a link the admin shared, or the state of its email.
const deliveryLabels: Record<string, string> = { QUEUED: "Email sending", PROCESSING: "Email sending", SENT: "Email sent", DELIVERED: "Email delivered", BOUNCED: "Email failed", FAILED: "Email failed", CANCELLED: "Email cancelled" };
const deliveryLabel = (status?: string) => (status ? deliveryLabels[status] ?? status : "Shared by link");

const PAGE_SIZE = 10;
// Resend gives an open invitation a new link; for someone who accepted but hasn't finished, it emails a reminder.
const canResend = (invite: InviteRow, sendEmail: boolean) => Boolean(invite.email) && (invite.status === "ACTIVE" || (invite.status === "ACCEPTED" && !invite.profileComplete && sendEmail));
const canRevoke = (invite: InviteRow) => invite.status === "ACTIVE";

export function StaffInvitePanel({ invites, emailReady = false }: { invites: InviteRow[]; emailReady?: boolean }) {
  const router = useRouter();
  const confirm = useConfirm();
  const toast = useToast();
  const [pending, setPending] = useState<"create" | string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [sendEmail, setSendEmail] = useState(emailReady);
  const [notice, setNotice] = useState<string | null>(null);
  const [shown, setShown] = useState(PAGE_SIZE);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkLinks, setBulkLinks] = useState("");
  const visible = invites.slice(0, shown);
  const selectable = (invite: InviteRow) => canResend(invite, sendEmail) || canRevoke(invite);
  const chosen = invites.filter((invite) => selected.has(invite.id) && selectable(invite));
  const resendable = chosen.filter((invite) => canResend(invite, sendEmail));
  const revocable = chosen.filter(canRevoke);
  const visibleSelectable = visible.filter(selectable);
  const allVisibleChosen = visibleSelectable.length > 0 && visibleSelectable.every((invite) => selected.has(invite.id));

  function toggle(id: string, on: boolean) {
    const next = new Set(selected);
    if (on) next.add(id); else next.delete(id);
    setSelected(next);
  }

  async function bulkAction(action: "resend" | "revoke") {
    const targets = action === "resend" ? resendable : revocable;
    if (!targets.length) return;
    if (action === "revoke" && !await confirm({ title: `Revoke ${targets.length} ${targets.length === 1 ? "invitation" : "invitations"}?`, message: <p>{targets.length === 1 ? "Its link stops" : "Their links stop"} working straight away. You can invite the same people again later.</p>, confirmLabel: "Revoke", tone: "danger" })) return;
    setPending(`bulk-${action}`); setError(null); setNotice(null); setInviteUrl(null); setBulkLinks("");
    try {
      const response = await fetch("/api/v1/staff-invites/bulk", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action, ids: targets.map((invite) => invite.id), sendEmail }) });
      const body = (await response.json().catch(() => null)) as { error?: string; done?: number; skipped?: { email: string | null; reason: string }[]; linksWorkbook?: string } | null;
      if (!response.ok || !body) throw new Error(body?.error ?? "The invitations could not be updated.");
      const skipped = body.skipped ?? [];
      const verb = action === "revoke" ? "revoked" : sendEmail ? "resent" : "given new links";
      const summary = `${body.done ?? 0} ${body.done === 1 ? "invitation" : "invitations"} ${verb}.`;
      // Skipped invitations need reading, so they stay on the page; a clean run is just a confirmation.
      if (skipped.length) setNotice(`${summary} ${skipped.length} skipped: ${skipped.slice(0, 3).map((item) => `${item.email ?? "invitation"} (${item.reason})`).join("; ")}${skipped.length > 3 ? "; …" : ""}`);
      else toast.show(summary);
      if (body.linksWorkbook) setBulkLinks(body.linksWorkbook);
      setSelected(new Set());
      router.refresh();
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Connection lost."); }
    finally { setPending(null); }
  }

  async function createInvite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setPending("create");
    setError(null);
    setInviteUrl(null);
    setCopied(false);
    try {
      const response = await fetch("/api/v1/staff-invites", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...Object.fromEntries(new FormData(form).entries()), sendEmail }),
      });
      const body = (await response.json().catch(() => null)) as { error?: string; inviteUrl?: string; emailQueued?: boolean } | null;
      if (!response.ok || !body?.inviteUrl) throw new Error(body?.error ?? "The staff invitation could not be created.");
      setInviteUrl(body.inviteUrl);
      toast.show(body.emailQueued ? "Invitation email queued." : "Private invitation link created.");
      form.reset();
      router.refresh();
    } catch (createError) {
      setError(createError instanceof Error ? createError.message : "The staff invitation could not be created.");
    } finally {
      setPending(null);
    }
  }

  async function copyInvite() {
    if (!inviteUrl) return;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
    } catch {
      setError("Copy was blocked by the browser. Select the link and copy it manually.");
    }
  }

  async function revokeInvite(id: string) {
    if (!await confirm({ title: "Revoke this invitation?", message: <p>The link stops working straight away. You can invite the same person again later.</p>, confirmLabel: "Revoke", tone: "danger" })) return;
    setPending(id);
    setError(null);
    try {
      const response = await fetch(`/api/v1/staff-invites/${id}`, { method: "DELETE" });
      const body = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) throw new Error(body?.error ?? "The invitation could not be revoked.");
      router.refresh();
    } catch (revokeError) {
      setError(revokeError instanceof Error ? revokeError.message : "The invitation could not be revoked.");
    } finally {
      setPending(null);
    }
  }

  async function resendInvite(invite: InviteRow) {
    setPending(invite.id); setError(null); setNotice(null); setInviteUrl(null);
    try {
      const response = await fetch(`/api/v1/staff-invites/${invite.id}/resend`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sendEmail, action: invite.status === "ACCEPTED" ? "remind" : "resend" }) });
      const body = await response.json() as { error?: string; inviteUrl?: string; emailQueued?: boolean };
      if (!response.ok) throw new Error(body.error ?? "Invitation could not be resent.");
      if (body.inviteUrl) setInviteUrl(body.inviteUrl);
      toast.show(body.emailQueued ? "Email queued." : "New private link created. The previous link no longer works.");
      router.refresh();
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Connection lost."); }
    finally { setPending(null); }
  }

  return <section className="surface staff-invite-panel">
    <div className="surface-header"><h2><UserPlus size={18} /> Invite college staff</h2></div>
    <div className="surface-body form-grid">
      <form className="invite-create-grid" onSubmit={createInvite}>
        <div className="field"><label htmlFor="staffEmail">Google email</label><input className="input" id="staffEmail" name="email" type="email" placeholder="teacher@college.edu" required /></div>
        <div className="field"><label htmlFor="staffRole">Access role</label><select className="select" id="staffRole" name="role" defaultValue="teacher"><option value="teacher">Teacher</option><option value="admin">College administrator</option></select></div>
        <Button type="submit" disabled={pending !== null}>{pending === "create" ? <LoaderCircle className="spin" size={18} /> : sendEmail ? <Mail size={18} /> : <Link2 size={18} />} {sendEmail ? "Send invitation" : "Create private link"}</Button>
      </form>
      <label className="field"><span><input type="checkbox" checked={sendEmail} disabled={!emailReady || pending !== null} onChange={(event) => setSendEmail(event.target.checked)} /> Email invitation</span></label>
      {!emailReady ? <p className="form-error">Email delivery is not configured. Private links are available.</p> : null}
      {notice ? <p role="status">{notice}</p> : null}
      <p className="field-hint">The link works once, expires after seven days, and must be accepted with the invited Google email.</p>
      {inviteUrl ? <div className="invite-link-result" role="status"><div><strong>Invitation ready</strong><span>Copy and share this link privately. It cannot be recovered after you leave this page.</span></div><input className="input" value={inviteUrl} aria-label="Generated staff invitation link" readOnly /><Button variant="secondary" onClick={copyInvite}><Copy size={17} /> {copied ? "Copied" : "Copy link"}</Button></div> : null}
      {error ? <div className="info-panel danger" role="alert"><h3>Invitation not ready</h3><p>{error}</p></div> : null}
    </div>
    {invites.length ? <>
      {chosen.length ? <div className="bulk-bar is-sticky" role="region" aria-label="Selected invitations"><strong>{chosen.length} selected</strong><div className="request-actions">
        <Button variant="secondary" disabled={pending !== null || !resendable.length} onClick={() => void bulkAction("resend")}>{pending === "bulk-resend" ? <LoaderCircle className="spin" size={17} /> : <RotateCw size={17} />} {sendEmail ? "Resend" : "New links"} ({resendable.length})</Button>
        <Button variant="secondary" disabled={pending !== null || !revocable.length} onClick={() => void bulkAction("revoke")}>{pending === "bulk-revoke" ? <LoaderCircle className="spin" size={17} /> : <X size={17} />} Revoke ({revocable.length})</Button>
        <Button variant="ghost" disabled={pending !== null} onClick={() => setSelected(new Set())}>Clear</Button>
      </div></div> : null}
      {bulkLinks ? <div className="bulk-bar"><span>The previous links no longer work. Share the new ones privately.</span><Button variant="secondary" onClick={() => downloadWorkbook(bulkLinks, "collegebox-new-invitation-links.xlsx")}><Download size={17} /> Download new invitation links</Button></div> : null}
      <div className="data-table-wrap"><table className="data-table"><thead><tr><th className="select-col"><input type="checkbox" aria-label="Select all shown invitations" checked={allVisibleChosen} disabled={!visibleSelectable.length || pending !== null} onChange={(event) => { const next = new Set(selected); for (const invite of visibleSelectable) { if (event.target.checked) next.add(invite.id); else next.delete(invite.id); } setSelected(next); }} /></th><th>Invited account</th><th>Role</th><th>Invitation</th><th>Delivery</th><th>Onboarding</th><th>Expires</th><th aria-label="Actions" /></tr></thead><tbody>{visible.map((invite) => {
      const status = invite.isExpired ? "EXPIRED" : invite.status;
      return <tr key={invite.id}><td className="select-col">{selectable(invite) ? <input type="checkbox" aria-label={`Select invitation for ${invite.email ?? invite.role}`} checked={selected.has(invite.id)} disabled={pending !== null} onChange={(event) => toggle(invite.id, event.target.checked)} /> : null}</td><td>{invite.email ?? "Open one-time link"}</td><td>{invite.role === "admin" ? "Administrator" : invite.role === "teacher" ? "Teacher" : "Student"}</td><td><span className={`status-chip ${status === "ACCEPTED" ? "success" : status === "ACTIVE" ? "info" : "neutral"}`}>{status}</span></td><td>{deliveryLabel(invite.deliveryStatus)}</td><td>{invite.status === "ACCEPTED" ? invite.profileComplete ? "Complete" : "Profile pending" : "Not started"}</td><td>{new Date(invite.expiresAt).toLocaleDateString("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" })}</td><td>{canResend(invite, sendEmail) ? <Button size="icon" variant="ghost" title={invite.status === "ACCEPTED" ? "Send profile reminder" : "Resend with a new link"} aria-label={`Resend invitation for ${invite.email}`} onClick={() => void resendInvite(invite)} disabled={pending !== null}><RotateCw size={17} /></Button> : null}{canRevoke(invite) ? <Button size="icon" variant="ghost" aria-label={`Revoke invitation for ${invite.email ?? invite.role}`} title="Revoke invitation" onClick={() => revokeInvite(invite.id)} disabled={pending !== null}>{pending === invite.id ? <LoaderCircle className="spin" size={17} /> : <X size={17} />}</Button> : null}</td></tr>;
    })}</tbody></table></div>
      {invites.length > PAGE_SIZE ? <div className="list-footer"><span>Showing {visible.length} of {invites.length}</span>{shown < invites.length ? <div className="request-actions"><Button variant="secondary" onClick={() => setShown(shown + PAGE_SIZE)}><ChevronDown size={17} /> Show {Math.min(PAGE_SIZE, invites.length - shown)} more</Button><Button variant="ghost" onClick={() => setShown(invites.length)}>Show all</Button></div> : <Button variant="ghost" onClick={() => setShown(PAGE_SIZE)}>Show fewer</Button>}</div> : null}
    </> : null}
  </section>;
}
