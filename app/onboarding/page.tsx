import { redirect } from "next/navigation";
import { NotInvited } from "@/components/not-invited";
import { Wordmark } from "@/components/wordmark";
import { dashboardFor, requireUser } from "@/lib/auth/session";

export default async function OnboardingPage() {
  const user = await requireUser();
  if (user.onboardingComplete) redirect(dashboardFor(user));
  if (user.role !== "student") redirect("/staff-onboarding");
  if (user.studentInviteId && user.activeInstitutionId) redirect("/onboarding/invited-student");
  // Students join only through their college's roster invitation; there is no self-registration.
  if (!user.membershipStatus) return <NotInvited email={user.email} />;
  return <main className="auth-page"><section className="auth-card"><Wordmark /><div className="auth-copy"><h1 className="display-type">{user.membershipStatus === "PENDING" ? "Awaiting college approval." : "College access is paused."}</h1><p>{user.membershipStatus === "PENDING" ? "Your college administrator must verify your identity, roll number, and class before you can mark attendance." : "Contact your college administrator to review your access."}</p><a className="button button-secondary" href="/onboarding">Refresh status</a></div></section></main>;
}
