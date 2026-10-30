import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth/session";
import { getProgramSubjects, getTeacherClassOptions, getTeacherRecentClasses, getUserContext, shellUser } from "@/lib/data/live";
import { getTeacherOpenSession } from "@/lib/data/teacher-open-session";
import { StartSessionClient } from "./start-session-client";

// A teacher runs one session at a time, so with one already open, Start attendance goes straight back to it.
export default async function StartSessionPage() {
  const user = await requireRole("teacher");
  const running = await getTeacherOpenSession(user);
  if (running) redirect(`/teacher/session/${running.id}`);
  const [context, options, subjects, recent] = await Promise.all([getUserContext(user), getTeacherClassOptions(user), getProgramSubjects(user), getTeacherRecentClasses(user)]);
  return <StartSessionClient options={options} subjects={subjects} recent={recent} shellUser={shellUser(user, context.detail)} />;
}
