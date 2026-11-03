import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db/mongodb";
import { collections } from "@/lib/db/models";
import { pilotHealth, pilotOverview } from "@/lib/data/pilot-metrics";
import { alertsConfigured } from "@/lib/monitoring/alert";
import { pilotPeriod } from "../operator-frame";
import { PilotOverviewView } from "./pilot-view";

export const metadata = { title: "Pilot dashboard" };

// For CollegeBox operators: every college in the pilot side by side, and whether the service itself is healthy.
export default async function PilotDashboard({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const user = await requireUser();
  if (!user.isPlatformOperator) redirect("/get-started");
  const days = pilotPeriod((await searchParams).days);
  const data = collections(await getDatabase());
  const [colleges, health] = await Promise.all([pilotOverview(data, days), pilotHealth(data)]);
  // A server page renders once per request, so this is simply the request time.
  // eslint-disable-next-line react-hooks/purity
  return <PilotOverviewView email={user.email} days={days} colleges={colleges} health={health} alerts={alertsConfigured()} now={Date.now()} />;
}
