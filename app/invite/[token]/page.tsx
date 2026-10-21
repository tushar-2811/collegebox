import Link from "next/link";
import { getCurrentUser } from "@/lib/auth/session";
import { getActiveStaffInvite, StaffInviteError } from "@/lib/auth/staff-invites";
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
