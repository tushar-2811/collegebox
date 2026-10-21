import { requireRole } from "@/lib/auth/session";
import { getUserContext, shellUser } from "@/lib/data/live";
import { CheckInClient } from "./check-in-client";

export default async function StudentCheckInPage({ searchParams }: { searchParams: Promise<{ code?: string | string[] }> }) {
  const user = await requireRole("student");
  const context = await getUserContext(user);
  const rawCode = (await searchParams).code;
  const code = typeof rawCode === "string" && /^\d{6}$/.test(rawCode) ? rawCode : "";
  return <CheckInClient shellUser={shellUser(user, context.detail)} initialCode={code} />;
}
