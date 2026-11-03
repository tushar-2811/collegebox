import { notFound, redirect } from "next/navigation";
import { ObjectId } from "mongodb";
import { requireUser } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db/mongodb";
import { collections } from "@/lib/db/models";
import { collegePilotDetail } from "@/lib/data/pilot-metrics";
import { pilotPeriod } from "../../operator-frame";
import { CollegePilotView } from "./college-view";

export const metadata = { title: "College pilot" };

// For CollegeBox operators: one college in the pilot, in detail.
export default async function CollegePilotPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ days?: string }> }) {
  const user = await requireUser();
  if (!user.isPlatformOperator) redirect("/get-started");
  const { id } = await params;
  if (!ObjectId.isValid(id)) notFound();
  const days = pilotPeriod((await searchParams).days);
  const detail = await collegePilotDetail(collections(await getDatabase()), new ObjectId(id), days);
  if (!detail) notFound();
  // A server page renders once per request, so this is simply the request time.
  // eslint-disable-next-line react-hooks/purity
  return <CollegePilotView email={user.email} days={days} detail={detail} now={Date.now()} />;
}
