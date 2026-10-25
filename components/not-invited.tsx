import { Wordmark } from "@/components/wordmark";
import { NOT_INVITED_MESSAGE } from "@/lib/auth/invite-only";
import { SignOutButton } from "@/components/sign-out-button";

// Shown to a signed-in account that no college has invited (for example a session from before CollegeBox became invite only).
export function NotInvited({ email }: { email: string }) {
  return <main className="auth-page"><section className="auth-card"><Wordmark /><div className="auth-copy"><span className="eyebrow">{email}</span><h1 className="display-type">Not invited yet.</h1><p>{NOT_INVITED_MESSAGE}</p></div><SignOutButton /></section></main>;
}
