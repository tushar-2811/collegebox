import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { withTransaction } from "@/lib/db/mongodb";
import { collections } from "@/lib/db/models";
import { DEFAULT_MINIMUM_ATTENDANCE } from "@/lib/domain/attendance-buffer";
import { withApiGuard } from "@/lib/security/api-guard";

const inputSchema = z.object({ minimumAttendancePercent: z.number().int().min(1).max(100) });

// College-wide attendance rules an administrator can change. Today: the attendance minimum students are warned about.
async function updateSettings(request: Request) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin" || !user.onboardingComplete || !user.activeInstitutionId) return NextResponse.json({ error: "An active college administrator is required." }, { status: 403 });
  const parsed = inputSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Enter a whole-number minimum between 1 and 100." }, { status: 400 });
  const institutionId = new ObjectId(user.activeInstitutionId);
  const minimum = parsed.data.minimumAttendancePercent;
  const changed = await withTransaction(async (database, session) => {
    const data = collections(database);
    const institution = await data.institutions.findOne({ _id: institutionId }, { session, projection: { minimumAttendancePercent: 1 } });
    if (!institution) return false;
    const before = institution.minimumAttendancePercent ?? DEFAULT_MINIMUM_ATTENDANCE;
    if (before === minimum) return true;
    const now = new Date();
    await data.institutions.updateOne({ _id: institutionId }, { $set: { minimumAttendancePercent: minimum, updatedAt: now } }, { session });
    await data.auditEvents.insertOne({ institutionId, actorId: new ObjectId(user.id), action: "ATTENDANCE_MINIMUM_UPDATED", resourceType: "institution", resourceId: institutionId, before: { minimumAttendancePercent: before }, after: { minimumAttendancePercent: minimum }, createdAt: now }, { session });
    return true;
  });
  return changed ? NextResponse.json({ minimumAttendancePercent: minimum }) : NextResponse.json({ error: "College not found." }, { status: 404 });
}

export const PATCH = withApiGuard(updateSettings, { limit: 20, recentAdmin: true });
