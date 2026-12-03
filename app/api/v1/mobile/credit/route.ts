import { NextResponse } from "next/server";
import { creditFaqWithSupportEmail, waitlistOpenTo } from "@/lib/student-money/config";
import { getStudentMoneyConfig, onCreditWaitlist, studentAudience } from "@/lib/student-money/load";
import { mobileUser, noStore } from "@/lib/mobile/api";
import { withApiGuard } from "@/lib/security/api-guard";

// The first-credit-line pages (/student/credit and /student/credit/magic-pay) for the app: whether they're open to this
// student, the page copy from the config, and whether they've joined the waitlist.
async function credit() {
  const guard = await mobileUser("student");
  if (guard.response) return guard.response;
  const { user } = guard;
  const [config, audience] = await Promise.all([getStudentMoneyConfig(), studentAudience(user)]);
  const waitlist = config.creditWaitlist;
  if (!waitlistOpenTo(waitlist, audience)) return NextResponse.json({ open: false }, noStore);
  const joined = await onCreditWaitlist(user.id);
  const faq = creditFaqWithSupportEmail(waitlist.page.faq.items, process.env.SUPPORT_EMAIL);
  const page = { ...waitlist.page, faq: { ...waitlist.page.faq, items: faq } };
  return NextResponse.json({
    open: true,
    joined,
    cardName: (user.name.trim() || "Your name").toUpperCase().slice(0, 24),
    page,
    faq,
    magic: waitlist.magic,
  }, noStore);
}

export const GET = withApiGuard(credit, { limit: 60 });
