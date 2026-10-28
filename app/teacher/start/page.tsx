import { requireRole } from "@/lib/auth/session";
import { getProgramSubjects, getTeacherClassOptions, getTeacherRecentClasses, getUserContext, shellUser } from "@/lib/data/live";
import { StartSessionClient } from "./start-session-client";

export default async function StartSessionPage() {
  const user = await requireRole("teacher");
  const [context, options, subjects, recent] = await Promise.all([getUserContext(user), getTeacherClassOptions(user), getProgramSubjects(user), getTeacherRecentClasses(user)]);
  return <StartSessionClient options={options} subjects={subjects} recent={recent} shellUser={shellUser(user, context.detail)} />;
}
