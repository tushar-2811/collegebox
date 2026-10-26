import Link from "next/link";
import { Wordmark } from "@/components/wordmark";

// Colleges are added by the CollegeBox team, who invite each college's first administrator.
export default function CollegeRegistration() {
  return <main className="auth-page"><section className="auth-card"><Wordmark /><div className="auth-copy"><span className="eyebrow">College registration</span><h1 className="display-type">CollegeBox is invite only.</h1><p>The CollegeBox team sets up each college and emails an invitation to its first administrator. Administrators then invite their teachers and students.</p></div><Link className="button button-secondary" href="/sign-in">Sign in with an invitation</Link><p className="legal-copy"><Link href="/privacy">Privacy notice</Link> · <Link href="/terms">Terms</Link></p></section></main>;
}
