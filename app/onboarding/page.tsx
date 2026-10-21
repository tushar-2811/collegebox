import { redirect } from "next/navigation";
import { Wordmark } from "@/components/wordmark";
import { dashboardFor, requireUser } from "@/lib/auth/session";
import { getRegisteredInstitutions } from "@/lib/data/academic-catalog";
import { OnboardingClient } from "./onboarding-client";

export default async function OnboardingPage() {
  const user = await requireUser();
  if (user.onboardingComplete) redirect(dashboardFor(user));
  if (user.role !== "student") redirect("/staff-onboarding");
  if (user.studentInviteId && user.activeInstitutionId) redirect("/onboarding/invited-student");
  if (user.membershipStatus) return <main className="auth-page"><section className="auth-card"><Wordmark /><div className="auth-copy"><h1 className="display-type">{user.membershipStatus === "PENDING" ? "Awaiting college approval." : "College access is paused."}</h1><p>{user.membershipStatus === "PENDING" ? "Your college administrator must verify your identity, roll number, and class before you can mark attendance." : "Contact your college administrator to review your access. Re-submitting a profile cannot restore it."}</p><a className="button button-secondary" href="/onboarding">Refresh status</a></div></section></main>;
  const institutions = await getRegisteredInstitutions();
  return (
    <main className="auth-page">
      <section className="auth-card wide-auth-card">
        <Wordmark />
        <div className="auth-copy">
          <span className="eyebrow">One-time setup</span>
          <h1 className="display-type">Tell us where you study.</h1>
          <p>These details create your college profile and determine which attendance sessions you can join.</p>
        </div>
        <OnboardingClient name={user.name} email={user.email} initialInstitutions={institutions} />
      </section>
    </main>
  );
}
