import type { Metadata, Viewport } from "next";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth/session";
import { creditFaqWithSupportEmail, waitlistOpenTo } from "@/lib/student-money/config";
import { getStudentMoneyConfig, onCreditWaitlist, studentAudience } from "@/lib/student-money/load";
import { CreditLanding } from "./credit-landing";

export const metadata: Metadata = { title: "Your first credit line" };
// The screen is white end to end, so the phone's status bar matches it.
export const viewport: Viewport = { themeColor: "#ffffff" };

// The "first credit line" screen: the vision (a first credit line on UPI for students new to credit, on the way to an
// AI-native bank) and the waitlist sign-up. Opened from the banner; every word comes from config. Students the
// config doesn't show the banner to are sent home.
export default async function CreditLinePage() {
  const user = await requireRole("student");
  const [config, audience] = await Promise.all([getStudentMoneyConfig(), studentAudience(user)]);
  const waitlist = config.creditWaitlist;
  if (!waitlistOpenTo(waitlist, audience)) redirect("/student");
  const joined = await onCreditWaitlist(user.id);
  const faq = creditFaqWithSupportEmail(waitlist.page.faq.items, process.env.SUPPORT_EMAIL);
  const page = { ...waitlist.page, faq: { ...waitlist.page.faq, items: faq } };
  const cardName = (user.name.trim() || "Your name").toUpperCase().slice(0, 24);
  return <CreditLanding page={page} faq={faq} joined={joined} cardName={cardName} />;
}
