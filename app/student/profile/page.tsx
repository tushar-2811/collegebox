import { ProductShell } from "@/components/product-shell";
import { requireRole } from "@/lib/auth/session";
import { getUserContext, shellUser } from "@/lib/data/live";
import { CreditWaitlistCard } from "@/components/credit-waitlist-card";
import { waitlistOpenTo } from "@/lib/student-money/config";
import { getStudentMoneyConfig, onCreditWaitlist, studentAudience } from "@/lib/student-money/load";

export default async function StudentProfilePage() {
  const user = await requireRole("student");
  const [context, config, audience] = await Promise.all([getUserContext(user), getStudentMoneyConfig(), studentAudience(user)]);
  const profile = context.profile;
  const waitlist = config.creditWaitlist;
  const showWaitlist = waitlist.rules.showOn.includes("profile") && waitlistOpenTo(waitlist, audience);
  const joined = showWaitlist ? await onCreditWaitlist(user.id) : false;
  return <ProductShell role="student" context="Personal and enrollment details" user={shellUser(user, context.detail)}><div className="page-heading"><div><span className="eyebrow">Profile</span><h1>Your college identity.</h1><p>These values are loaded from your saved student profile.</p></div></div><section className="surface profile-card"><div className="surface-body form-grid"><div className="two-column-fields"><div className="field"><label>Full name</label><input className="input" value={profile?.fullName ?? user.name} readOnly /></div><div className="field"><label>Google email</label><input className="input" value={user.email} readOnly /></div><div className="field"><label>Roll number</label><input className="input" value={profile?.rollNumber ?? ""} readOnly /></div><div className="field"><label>College</label><input className="input" value={profile?.college ?? ""} readOnly /></div><div className="field"><label>Course</label><input className="input" value={profile?.program ?? ""} readOnly /></div><div className="field"><label>Domain</label><input className="input" value={profile?.domain ?? ""} readOnly /></div><div className="field"><label>Class</label><input className="input" value={profile?.className ?? ""} readOnly /></div><div className="field"><label>Semester</label><input className="input" value={profile?.semester ?? ""} readOnly /></div></div></div></section>{showWaitlist ? <div className="money-waitlist"><CreditWaitlistCard copy={waitlist.copy} joined={joined} /></div> : null}</ProductShell>;
}
