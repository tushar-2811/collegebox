import type { Metadata, Viewport } from "next";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth/session";
import { waitlistOpenTo } from "@/lib/student-money/config";
import { getStudentMoneyConfig, onCreditWaitlist, studentAudience } from "@/lib/student-money/load";
import { MagicLanding } from "./magic-landing";

export const metadata: Metadata = { title: "Magic Pay" };
export const viewport: Viewport = { themeColor: "#ffffff" };

// The Magic Pay page: the Magic Wallet you link to your own bank and pay with by face or palm. Opened from the Magic
// Pay section of /student/credit; the same waitlist and the same audience rules apply. Every word comes from config.
export default async function MagicPayPage() {
  const user = await requireRole("student");
  const [config, audience] = await Promise.all([getStudentMoneyConfig(), studentAudience(user)]);
  const waitlist = config.creditWaitlist;
  if (!waitlistOpenTo(waitlist, audience)) redirect("/student");
  const joined = await onCreditWaitlist(user.id);
  return <MagicLanding magic={waitlist.magic} join={waitlist.page.join} faq={waitlist.magic.faq.items} joined={joined} />;
}
