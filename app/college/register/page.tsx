import Link from "next/link";
import { ObjectId } from "mongodb";
import { Wordmark } from "@/components/wordmark";
import { requireUser } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db/mongodb";
import { collections } from "@/lib/db/models";
import { CollegeApplicationForm } from "./application-form";

export default async function CollegeRegistration({ searchParams }: { searchParams: Promise<{ new?: string }> }) {
  const user = await requireUser();
  const latest = await collections(await getDatabase()).institutionApplications.findOne({ applicantUserId: new ObjectId(user.id) }, { sort: { createdAt: -1 } });
  const startNew = (await searchParams).new === "1" && latest?.status === "REJECTED";
  return <main className="auth-page"><section className="auth-card wide-auth-card"><Wordmark /><div className="auth-copy"><span className="eyebrow">College registration</span><h1 className="display-type">{latest && !startNew ? latest.collegeName : "Register your college."}</h1></div>{latest && !startNew ? <div className="form-grid"><span className={`status-chip ${latest.status === "APPROVED" ? "success" : latest.status === "REJECTED" ? "danger" : "warning"}`}>{latest.status}</span><p>{latest.status === "PENDING" ? "Your college is awaiting verification. No college-admin access has been granted yet." : latest.status === "APPROVED" ? "Your college is approved. Accept your first-administrator invitation from your account or email, then complete college setup." : "Your application was not approved."}</p>{latest.reviewReason ? <p>{latest.reviewReason}</p> : null}<Link className="button button-primary" href="/get-started">Open your account</Link>{latest.status === "REJECTED" ? <Link className="button button-secondary" href="/college/register?new=1">Submit a new application</Link> : null}<Link className="button button-ghost" href="/college/register">Refresh status</Link></div> : <CollegeApplicationForm name={user.name} email={user.email} />}<p className="legal-copy"><Link href="/privacy">Privacy notice</Link> · <Link href="/terms">Terms</Link></p></section></main>;
}