import { ProductShell } from "@/components/product-shell";
import { CreditBanner } from "@/components/credit-banner";
import { requireRole } from "@/lib/auth/session";
import { getUserContext, shellUser } from "@/lib/data/live";
import { getStudentIdCard, studentIdAvailable } from "@/lib/data/student-id";
import { showWaitlistOn } from "@/lib/student-money/config";
import { getStudentMoneyConfig, onCreditWaitlist, studentAudience } from "@/lib/student-money/load";
import { StudentProfileView } from "./student-profile-view";

export default async function StudentProfilePage() {
  const user = await requireRole("student");
  const [context, card, config, audience] = await Promise.all([getUserContext(user), getStudentIdCard(user), getStudentMoneyConfig(), studentAudience(user)]);
  const waitlist = config.creditWaitlist;
  const showWaitlist = showWaitlistOn("profile", waitlist, audience);
  const joined = showWaitlist ? await onCreditWaitlist(user.id) : false;
  return (
    <ProductShell role="student" context="Your student ID and details" user={shellUser(user, context.detail)}>
      <StudentProfileView
        card={card}
        email={user.email}
        verifiable={studentIdAvailable()}
        extra={showWaitlist ? <div className="waitlist-slot"><CreditBanner copy={waitlist.banner} joined={joined} /></div> : null}
      />
    </ProductShell>
  );
}
