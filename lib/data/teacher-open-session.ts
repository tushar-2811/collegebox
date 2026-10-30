import "server-only";
import { ObjectId } from "mongodb";
import type { AppUser } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db/mongodb";
import { collections } from "@/lib/db/models";

export type OpenSessionSummary = { id: string; subject: string; className: string; sessionType: "LECTURE" | "LAB"; labGroupName: string | null; manual: boolean; closesAt: string };

// The attendance session this teacher has running right now, if any (a teacher can run only one at a time). Used to
// bring them back to it after closing the tab or app.
export async function getTeacherOpenSession(user: AppUser): Promise<OpenSessionSummary | null> {
  if (user.role !== "teacher" || !user.activeInstitutionId) return null;
  const data = collections(await getDatabase());
  const session = await data.attendanceSessions.findOne(
    { institutionId: new ObjectId(user.activeInstitutionId), teacherId: new ObjectId(user.id), state: "OPEN", closesAt: { $gt: new Date() } },
    { sort: { openedAt: -1 }, projection: { subjectName: 1, className: 1, sessionType: 1, labGroupName: 1, locationMode: 1, closesAt: 1 } },
  );
  if (!session) return null;
  return { id: session._id.toString(), subject: session.subjectName ?? session.className, className: session.className, sessionType: session.sessionType ?? "LECTURE", labGroupName: session.labGroupName ?? null, manual: session.locationMode === "MANUAL", closesAt: session.closesAt.toISOString() };
}
