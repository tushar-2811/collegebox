import { ProductShell } from "@/components/product-shell";
import { CreditBanner } from "@/components/credit-banner";
import { requireRole } from "@/lib/auth/session";
import { getUserContext, shellUser } from "@/lib/data/live";
import { getStudentIdCard, studentIdAvailable } from "@/lib/data/student-id";
import { listMyCorrections } from "@/lib/data/profile-corrections";
import { showWaitlistOn } from "@/lib/student-money/config";
import { getStudentMoneyConfig, onCreditWaitlist, studentAudience } from "@/lib/student-money/load";
import { StudentProfileView } from "./student-profile-view";

export default async function StudentProfilePage() {
  const user = await requireRole("student");
  const [context, card, config, audience, corrections] = await Promise.all([getUserContext(user), getStudentIdCard(user), getStudentMoneyConfig(), studentAudience(user), listMyCorrections(user)]);
  const waitlist = config.creditWaitlist;
  const showWaitlist = showWaitlistOn("profile", waitlist, audience);
  const joined = showWaitlist ? await onCreditWaitlist(user.id) : false;
  return (
    <ProductShell role="student" context="Your student ID and details" user={shellUser(user, context.detail)}>
      <StudentProfileView
        card={card}
        email={user.email}
        verifiable={studentIdAvailable()}
        corrections={corrections.map((correction) => ({ id: correction.id, label: correction.label, requestedValue: correction.requestedValue, status: correction.status, adminNote: correction.adminNote, createdAt: correction.createdAt.toISOString() }))}
        extra={showWaitlist ? <div className="waitlist-slot"><CreditBanner copy={waitlist.banner} joined={joined} /></div> : null}
      />
    </ProductShell>
  );
}
