import { NextResponse } from "next/server";
import { waitlistOpenTo } from "@/lib/student-money/config";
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
  const support = process.env.SUPPORT_EMAIL?.trim();
  // Answers that need the support address are left out until SUPPORT_EMAIL is set, as on the website.
  const faq = waitlist.page.faq.items.flatMap((item) => (!item.a.includes("{supportEmail}") ? [item] : support ? [{ ...item, a: item.a.replaceAll("{supportEmail}", support) }] : []));
  return NextResponse.json({
    open: true,
    joined,
    cardName: (user.name.trim() || "Your name").toUpperCase().slice(0, 24),
    page: waitlist.page,
    faq,
    magic: waitlist.magic,
  }, noStore);
}

export const GET = withApiGuard(credit, { limit: 60 });
