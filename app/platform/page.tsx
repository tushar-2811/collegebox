import Link from "next/link";
import { redirect } from "next/navigation";
import { Plus } from "lucide-react";
import { OperatorFrame } from "./operator-frame";
import { requireUser } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db/mongodb";
import { collections } from "@/lib/db/models";
import { emailConfigured } from "@/lib/email/outbox";
import { ApplicationReview } from "./application-review";

export default async function PlatformPage() {
  const user = await requireUser();
  if (!user.isPlatformOperator) redirect("/get-started");
  const applications = await collections(await getDatabase()).institutionApplications.find({ status: "PENDING" }).sort({ createdAt: 1 }).limit(100).toArray();
  return <OperatorFrame email={user.email} current="applications"><div className="legal-content operator-applications"><div className="page-heading"><div><span className="eyebrow">CollegeBox operator</span><h1>College applications.</h1></div><div className="page-actions"><Link className="button button-primary" href="/internal/add-new-college"><Plus size={17} /> Add new college</Link><Link className="button button-secondary" href="/get-started">Your account</Link></div></div>{!applications.length ? <p>No pending applications.</p> : applications.map((application) => <section key={application._id.toString()}><div className="form-grid"><h2>{application.collegeName}</h2><a href={application.website} target="_blank" rel="noreferrer">{application.website}</a><p>{application.contactName} / {application.applicantEmail} / {application.contactPhone}</p><p>{application.address}</p><ApplicationReview id={application._id.toString()} emailReady={emailConfigured()} /></div></section>)}</div></OperatorFrame>;
}
