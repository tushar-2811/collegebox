import Link from "next/link";
import { Wordmark } from "@/components/wordmark";

export default function TermsPage() {
  return <main className="legal-page"><div className="legal-content"><Wordmark /><h1 className="display-type">Terms of use</h1><p>Updated 1 October 2026. These pilot terms require legal review and an approved college agreement before production use.</p>
    <section><div><h2>Authorized college use</h2><p>Use your own verified Google account and provide accurate college identity information. Student access requires college approval. Invitations must be accepted only by their intended recipient. Do not share accounts, impersonate students, fabricate location readings or attempt to access another person&apos;s or college&apos;s records.</p></div></section>
    <section><div><h2>Attendance decisions</h2><p>CollegeBox records teacher-led attendance and location-assisted claims without a biometric device. Browser readings are not tamper-proof proof of presence. Your college remains responsible for its attendance rules, manual decisions, corrections and official reports. Unresolved submissions require authorized review.</p></div></section>
    <section><div><h2>Devices and availability</h2><p>Digital check-in requires a usable browser and connection. Location failures may be resolved through teacher review or manual attendance. The college must maintain a contingency register for outages; uptime commitments and support response times belong in its agreement.</p></div></section>
    <section><div><h2>Corrections and suspension</h2><p>Contact your college for an attendance correction. Teachers may review their own sessions within seven days of closure; later changes require a college administrator. Material changes are audited. Colleges can suspend access and must resolve membership or roll-number disputes through an authorized administrator.</p></div></section>
    <section><div><h2>Data and contact</h2><p>The <Link href="/privacy">privacy notice</Link> describes collection and request channels. Retention, minor participation, legal responsibilities and any service commitments must be approved before live enrollment.</p></div></section>
    <p><Link href="/sign-in">Sign in</Link></p>
  </div></main>;
}