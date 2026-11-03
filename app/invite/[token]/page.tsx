import Link from "next/link";
import { getCurrentUser } from "@/lib/auth/session";
import { findInviteByToken, getActiveStaffInvite, StaffInviteError } from "@/lib/auth/staff-invites";
import { countEvent } from "@/lib/analytics/funnel";
import { Wordmark } from "@/components/wordmark";
import { getDatabase } from "@/lib/db/mongodb";
import { collections } from "@/lib/db/models";
import { InviteAcceptClient } from "./invite-accept-client";

export default async function StaffInvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const database = await getDatabase();
  let invite = null;
  try {
    invite = await getActiveStaffInvite(database, token);
  } catch (error) {
    if (!(error instanceof StaffInviteError)) throw error;
  }

  // For the operator's funnel: why a link couldn't be used. (Opening a working link is recorded by the page in the
  // browser, so link previews in chat apps don't count as opens.)
  if (!invite) {
    const unusable = await findInviteByToken(database, token).catch(() => null);
    await countEvent({ institutionId: unusable?.institutionId ?? null, event: "invite_unusable", reason: !unusable ? "unknown_link" : unusable.status === "ACTIVE" ? "expired" : unusable.status === "ACCEPTED" ? "already_used" : "revoked", role: unusable?.role ?? null });
  }

  if (!invite) return <main className="auth-page"><section className="auth-card"><Wordmark /><div className="auth-copy"><span className="eyebrow">Invitation unavailable</span><h1 className="display-type">This link cannot be used.</h1><p>It may have expired, been revoked, or already been accepted.</p></div><Link className="button button-primary button-large" href="/sign-in">Go to sign in</Link></section></main>;

  const [institution, currentUser] = await Promise.all([
    collections(database).institutions.findOne({ _id: invite.institutionId, status: "ACTIVE", registrationStatus: "APPROVED" }),
    getCurrentUser(),
  ]);
  if (!institution) return <main className="auth-page"><section className="auth-card"><Wordmark /><div className="auth-copy"><span className="eyebrow">College unavailable</span><h1 className="display-type">This invitation is paused.</h1><p>The college linked to this invitation is not currently active.</p></div></section></main>;

  return <main className="auth-page">
    <section className="auth-card">
      <Wordmark />
      <div className="auth-copy"><span className="eyebrow">Private staff invitation</span><h1 className="display-type">Join your college.</h1><p>Accept the invitation, then complete your staff details.</p></div>
      <InviteAcceptClient token={token} institutionName={institution.name} role={invite.role} expectedEmail={invite.normalizedEmail} currentEmail={currentUser?.email ?? null} />
    </section>
  </main>;
}
