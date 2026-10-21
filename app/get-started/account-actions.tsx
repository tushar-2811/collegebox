"use client";

import { ArrowRight, Building2, Inbox, LoaderCircle, LogOut } from "lucide-react";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { clearFirebaseIdentity } from "@/lib/firebase/client";

export function AccountActions({ invitations, memberships }: { invitations: { id: string; college: string; role: string }[]; memberships: { institutionId: string; college: string; role: string; status: string; profileComplete: boolean }[] }) {
  const router = useRouter();
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  async function act(id: string, url: string, body: unknown) {
    setPending(id); setError(null);
    try {
      const response = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const result = await response.json() as { error?: string; redirectTo?: string };
      if (!response.ok) throw new Error(result.error ?? "Access could not be updated.");
      router.push(result.redirectTo ?? "/get-started"); router.refresh();
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Connection lost."); }
    finally { setPending(null); }
  }
  async function signOut() {
    setPending("sign-out"); setError(null);
    try { const response = await fetch("/api/v1/auth/session", { method: "DELETE" }); if (!response.ok) throw new Error("Sign-out failed."); await clearFirebaseIdentity(); router.replace("/sign-in"); router.refresh(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "Connection lost."); setPending(null); }
  }
  return <div className="form-grid">{invitations.length ? <section><h2><Inbox size={18} /> Your invitations</h2>{invitations.map((invite) => <div className="record-row" key={invite.id}><div><strong>{invite.college}</strong><p>{invite.role}</p></div><Button disabled={pending !== null} onClick={() => void act(invite.id, `/api/v1/staff-invites/${invite.id}/accept`, {})}>{pending === invite.id ? <LoaderCircle className="spin" size={17} /> : <ArrowRight size={17} />} Accept invitation</Button></div>)}</section> : null}{memberships.length ? <section><h2><Building2 size={18} /> Your colleges</h2>{memberships.map((membership) => <div className="record-row" key={membership.institutionId}><div><strong>{membership.college}</strong><p>{membership.role} / {membership.status}</p></div>{membership.status === "APPROVED" ? <Button variant="secondary" disabled={pending !== null} onClick={() => void act(membership.institutionId, "/api/v1/auth/institution", { institutionId: membership.institutionId })}>{membership.profileComplete ? "Open college" : "Complete profile"} <ArrowRight size={17} /></Button> : <span>{membership.status === "PENDING" ? "Awaiting college approval" : "Access paused"}</span>}</div>)}</section> : null}{error ? <p role="alert" className="form-error">{error}</p> : null}<Button variant="ghost" disabled={pending !== null} onClick={signOut}><LogOut size={17} /> Sign out</Button></div>;
}