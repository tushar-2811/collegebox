import { redirect } from "next/navigation";
import { ObjectId } from "mongodb";
import { Wordmark } from "@/components/wordmark";
import { dashboardFor, requireUser } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db/mongodb";
import { collections } from "@/lib/db/models";
import { acceptedStaffPlacement } from "@/lib/data/staff-placement";
import { StaffOnboardingClient } from "./staff-onboarding-client";
import { ProductShell } from "@/components/product-shell";
import { shellUser } from "@/lib/data/live";

export default async function StaffOnboardingPage() {
  const user = await requireUser();
  if (user.role === "student") redirect(dashboardFor(user));
  if (user.onboardingComplete) redirect(dashboardFor(user));
  if (!user.activeInstitutionId) return <ProductShell role={user.role} context="Access paused" user={shellUser(user, "Access paused")}><div className="page-heading"><div><h1>College access is paused.</h1><p>Contact your college administrator to review your membership.</p></div></div></ProductShell>;

  const database = await getDatabase();
  const institution = await collections(database).institutions.findOne({ _id: new ObjectId(user.activeInstitutionId), status: "ACTIVE" });
  if (!institution) redirect("/sign-in");
  const placement = user.role === "teacher" ? await acceptedStaffPlacement(database, institution._id, new ObjectId(user.id)) : null;

  return <main className="auth-page">
    <section className="auth-card wide-auth-card">
      <Wordmark />
      <div className="auth-copy">
        <span className="eyebrow">Staff invitation accepted</span>
        <h1 className="display-type">Complete your college profile.</h1>
        <p>You are joining {institution.name} as {user.role === "admin" ? "a college administrator" : "a teacher"}. {placement ? "Your college filled in these details. Check them and correct anything that is wrong." : "Add the details your college will use to identify you."}</p>
      </div>
      <StaffOnboardingClient name={user.name} email={user.email} role={user.role} prefill={placement ? { fullName: placement.fullName, designation: placement.designation, employeeId: placement.employeeId, phoneNumber: placement.phoneNumber } : null} />
    </section>
  </main>;
}
