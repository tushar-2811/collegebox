import { requireRole } from "@/lib/auth/session";
import { getProgramSubjects, getTeacherClassOptions, getUserContext, shellUser } from "@/lib/data/live";
import { StartSessionClient } from "./start-session-client";

export default async function StartSessionPage() {
  const user = await requireRole("teacher");
  const [context, options, subjects] = await Promise.all([getUserContext(user), getTeacherClassOptions(user), getProgramSubjects(user)]);
  return <StartSessionClient options={options} subjects={subjects} shellUser={shellUser(user, context.detail)} />;
}
