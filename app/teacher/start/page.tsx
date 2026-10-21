import { requireRole } from "@/lib/auth/session";
import { getTeacherClassOptions, getUserContext, shellUser } from "@/lib/data/live";
import { StartSessionClient } from "./start-session-client";

export default async function StartSessionPage() {
  const user = await requireRole("teacher");
  const [context, options] = await Promise.all([getUserContext(user), getTeacherClassOptions(user)]);
  return <StartSessionClient options={options} shellUser={shellUser(user, context.detail)} />;
}
