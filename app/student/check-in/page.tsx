import { requireRole } from "@/lib/auth/session";
import { getUserContext, shellUser } from "@/lib/data/live";
import { CheckInClient } from "./check-in-client";

export default async function StudentCheckInPage({ searchParams }: { searchParams: Promise<{ code?: string | string[]; session?: string | string[] }> }) {
  const user = await requireRole("student");
  const context = await getUserContext(user);
  const params = await searchParams;
  const code = typeof params.code === "string" && /^\d{6}$/.test(params.code) ? params.code : "";
  // Opened from the "Class is live" card: check in to that session without typing the code.
  const sessionId = typeof params.session === "string" && /^[0-9a-f]{24}$/i.test(params.session) ? params.session : "";
  return <CheckInClient shellUser={shellUser(user, context.detail)} initialCode={code} initialSessionId={sessionId} />;
}
