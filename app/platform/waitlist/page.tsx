import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db/mongodb";
import { collections } from "@/lib/db/models";
import { creditWaitlistOverview } from "@/lib/data/credit-waitlist-metrics";
import { loadStudentMoneyConfig } from "@/lib/student-money/load";
import { WaitlistView } from "./waitlist-view";

export const metadata = { title: "Credit waitlist" };

// For CollegeBox operators: who asked to hear about a first credit line, per college and over time.
export default async function CreditWaitlistDashboard() {
  const user = await requireUser();
  if (!user.isPlatformOperator) redirect("/get-started");
  const { config, source } = await loadStudentMoneyConfig();
  const overview = await creditWaitlistOverview(collections(await getDatabase()), config.creditWaitlist);
  // A server page renders once per request, so this is simply the request time.
  // eslint-disable-next-line react-hooks/purity
  return <WaitlistView email={user.email} overview={overview} config={config.creditWaitlist} source={source} now={Date.now()} />;
}
