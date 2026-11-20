import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getCurrentUser } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db/mongodb";
import { collections } from "@/lib/db/models";
import { withApiGuard } from "@/lib/security/api-guard";

// The student's classes that are taking attendance right now and that they haven't checked into yet, for the
// "Class is live" card on the student home. Only sessions with the student on the roster are returned.
async function liveClasses() {
  const user = await getCurrentUser();
  if (!user || user.role !== "student" || !user.activeInstitutionId) return NextResponse.json({ classes: [] });
  const institutionId = new ObjectId(user.activeInstitutionId);
  const data = collections(await getDatabase());
  const waiting = await data.attendanceRecords.find({ institutionId, studentId: new ObjectId(user.id), status: "NOT_MARKED" }, { projection: { sessionId: 1 } }).sort({ createdAt: -1 }).limit(20).toArray();
  if (!waiting.length) return NextResponse.json({ classes: [] });
  const sessions = await data.attendanceSessions.find({ _id: { $in: waiting.map((record) => record.sessionId) }, institutionId, state: "OPEN", closesAt: { $gt: new Date() } }).sort({ closesAt: 1 }).toArray();
  return NextResponse.json({
    classes: sessions.map((session) => ({ id: session._id.toString(), subject: session.subjectName ?? session.className, className: session.className, sessionType: session.sessionType ?? "LECTURE", labGroupName: session.labGroupName ?? null, teacher: session.teacherName, closesAt: session.closesAt.toISOString(), requireCode: Boolean(session.requireCode), manual: session.locationMode === "MANUAL", bluetooth: session.locationMode === "BLUETOOTH" })),
  });
}

export const GET = withApiGuard(liveClasses, { limit: 60 });
