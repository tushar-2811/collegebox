"use client";

import { Copy, Link2, LoaderCircle, Mail, RotateCw, UserPlus, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";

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

export function StaffInvitePanel({ invites, emailReady = false }: { invites: InviteRow[]; emailReady?: boolean }) {
  const router = useRouter();
  const [pending, setPending] = useState<"create" | string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [sendEmail, setSendEmail] = useState(emailReady);
  const [notice, setNotice] = useState<string | null>(null);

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
      setNotice(body.emailQueued ? "Invitation email queued." : "Private invitation link created.");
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
    if (!window.confirm("Revoke this invitation link? It will stop working immediately.")) return;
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
      setNotice(body.emailQueued ? "Email queued." : "New private link created. The previous link is invalid.");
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
    {invites.length ? <div className="data-table-wrap"><table className="data-table"><thead><tr><th>Invited account</th><th>Role</th><th>Invitation</th><th>Delivery</th><th>Onboarding</th><th>Expires</th><th aria-label="Actions" /></tr></thead><tbody>{invites.map((invite) => {
      const status = invite.isExpired ? "EXPIRED" : invite.status;
      return <tr key={invite.id}><td>{invite.email ?? "Open one-time link"}</td><td>{invite.role === "admin" ? "Administrator" : invite.role === "teacher" ? "Teacher" : "Student"}</td><td><span className={`status-chip ${status === "ACCEPTED" ? "success" : status === "ACTIVE" ? "info" : "neutral"}`}>{status}</span></td><td>{deliveryLabel(invite.deliveryStatus)}</td><td>{invite.status === "ACCEPTED" ? invite.profileComplete ? "Complete" : "Profile pending" : "Not started"}</td><td>{new Date(invite.expiresAt).toLocaleDateString("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" })}</td><td>{invite.email && (invite.status === "ACTIVE" || (invite.status === "ACCEPTED" && !invite.profileComplete && sendEmail)) ? <Button size="icon" variant="ghost" title={invite.status === "ACCEPTED" ? "Send profile reminder" : "Resend with a new link"} aria-label={`Resend invitation for ${invite.email}`} onClick={() => void resendInvite(invite)} disabled={pending !== null}><RotateCw size={17} /></Button> : null}{invite.status === "ACTIVE" ? <Button size="icon" variant="ghost" aria-label={`Revoke invitation for ${invite.email ?? invite.role}`} title="Revoke invitation" onClick={() => revokeInvite(invite.id)} disabled={pending !== null}>{pending === invite.id ? <LoaderCircle className="spin" size={17} /> : <X size={17} />}</Button> : null}</td></tr>;
    })}</tbody></table></div> : null}
  </section>;
}
