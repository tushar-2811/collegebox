import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { redirect } from "next/navigation";
import { Wordmark } from "@/components/wordmark";
import { requireUser } from "@/lib/auth/session";
import { NewCollegeForm } from "./new-college-form";

export default async function AddNewCollegePage() {
  const user = await requireUser();
  if (!user.isPlatformOperator) redirect("/get-started");

  return (
    <main className="legal-page internal-college-page">
      <div className="internal-college-content">
        <Wordmark />
        <div className="page-heading">
          <div>
            <Link className="back-link" href="/platform"><ArrowLeft size={16} /> Platform operations</Link>
            <span className="eyebrow">CollegeBox operator / {user.email}</span>
            <h1>Add a college.</h1>
            <p>Create the college and its initial academic catalog, then generate a private first-admin invitation link.</p>
          </div>
        </div>
        <div className="info-panel">
          <h3>Google sign-in, no email delivery</h3>
          <p>The invitation is tied to the admin’s Google email. Copy the one-time link and share it privately; the college and catalog are created together.</p>
        </div>
        <section className="surface">
          <div className="surface-header"><h2>College and first administrator</h2></div>
          <div className="surface-body"><NewCollegeForm /></div>
        </section>
      </div>
    </main>
  );
}
