import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { getDatabase, withTransaction } from "@/lib/db/mongodb";
import { collections } from "@/lib/db/models";
import { classifyCheckIn, locationSchema } from "@/lib/domain/attendance";
import type { GeoPoint } from "@/lib/domain/types";
import { decryptLocation, encryptLocation } from "@/lib/security/location";
import { claimOpenSession } from "@/lib/data/session-lifecycle";
import { withApiGuard } from "@/lib/security/api-guard";
import { deviceHash, readDeviceToken, rememberDevice } from "@/lib/security/device";

const codeSchema = z.string().regex(/^\d{6}$/);
const checkInSchema = z.object({
  code: codeSchema,
  location: locationSchema.nullable(),
});

async function findEligibleSession(code: string, userId: ObjectId, institutionId: ObjectId) {
  const database = await getDatabase();
  const data = collections(database);
  const session = await data.attendanceSessions.findOne({ institutionId, code, state: "OPEN", closesAt: { $gt: new Date() } });
  if (!session) return { error: "That attendance code is invalid or the session has closed." } as const;
  const [membership, enrollment, attendanceRecord] = await Promise.all([
    data.memberships.findOne({
      institutionId,
      userId,
      role: "student",
      status: "APPROVED",
      "studentProfile.programId": session.programId,
      "studentProfile.batchId": session.batchId,
      "studentProfile.termId": session.termId,
      "studentProfile.domainId": session.domainId,
      "studentProfile.classId": session.classId,
    }),
    data.studentEnrollments.findOne({
      institutionId,
      programId: session.programId,
      batchId: session.batchId,
      termId: session.termId,
      domainId: session.domainId,
      classId: session.classId,
      userId,
      status: "APPROVED",
    }),
    data.attendanceRecords.findOne({ institutionId, sessionId: session._id, studentId: userId }),
  ]);
  if (!membership || !enrollment || !attendanceRecord || !attendanceRecord.enrollmentId.equals(enrollment._id)) {
    return { error: "This session does not match your approved program, batch, semester, and class." } as const;
  }
  return { attendanceRecord, database, enrollment, session } as const;
}

async function findSession(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in to check in." }, { status: 401 });
  if (user.role !== "student") return NextResponse.json({ error: "Only students can check in." }, { status: 403 });
  if (!user.activeInstitutionId) return NextResponse.json({ error: "Complete student onboarding before checking in." }, { status: 403 });
  const code = new URL(request.url).searchParams.get("code") ?? "";
  if (!codeSchema.safeParse(code).success) return NextResponse.json({ error: "Enter a valid six-digit code." }, { status: 400 });
  const result = await findEligibleSession(code, new ObjectId(user.id), new ObjectId(user.activeInstitutionId));
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: 404 });
  return NextResponse.json({ session: { id: result.session._id.toString(), program: result.session.programName, batch: result.session.batchLabel, term: result.session.termName, domain: result.session.domainName, className: result.session.className, classCode: result.session.classCode, sessionType: result.session.sessionType ?? "LECTURE", labGroupName: result.session.labGroupName ?? null, subject: result.session.subjectName ?? null, teacher: result.session.teacherName, closesAt: result.session.closesAt } });
}

async function submitCheckIn(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in to check in." }, { status: 401 });
  if (user.role !== "student") return NextResponse.json({ error: "Only students can check in." }, { status: 403 });
  if (!user.activeInstitutionId) return NextResponse.json({ error: "Complete student onboarding before checking in." }, { status: 403 });
  const parsed = checkInSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid check-in details." }, { status: 400 });

  const userId = new ObjectId(user.id);
  const institutionId = new ObjectId(user.activeInstitutionId);
  const result = await findEligibleSession(parsed.data.code, userId, institutionId);
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: 404 });
  const { attendanceRecord, database, session } = result;
  const data = collections(database);
  if (attendanceRecord.status !== "NOT_MARKED") {
    return NextResponse.json({ error: "Your attendance is already recorded for this session." }, { status: 409 });
  }

  const teacherEvidence = session.teacherLocationEvidenceId ? await data.locationEvidence.findOne({ _id: session.teacherLocationEvidenceId, institutionId, sessionId: session._id, evidenceType: "TEACHER_ANCHOR" }) : null;
  const teacherLocation = teacherEvidence ? decryptLocation(teacherEvidence.encryptedLocation) as GeoPoint : null;
  let outcome = classifyCheckIn({ teacherLocation, studentLocation: parsed.data.location });
  const device = readDeviceToken(request);
  const hash = deviceHash(device.token);
  const now = new Date();
  const record = await withTransaction(async (transactionDatabase, transaction) => {
    const transactionData = collections(transactionDatabase);
    // Claiming the session serializes check-ins for it, so two check-ins from one phone cannot both pass this check.
    if (!await claimOpenSession(transactionDatabase, transaction, institutionId, session._id)) return null;
    const sameDevice = await transactionData.attendanceRecords.findOne({ institutionId, sessionId: session._id, deviceHash: hash, studentId: { $ne: userId } }, { session: transaction, projection: { _id: 1 } });
    if (sameDevice) outcome = { status: "PRESENT_UNVERIFIED", reason: "SHARED_DEVICE", distanceMetres: outcome.distanceMetres };
    const updatedRecord = await transactionData.attendanceRecords.findOneAndUpdate(
      { institutionId, sessionId: session._id, studentId: userId, status: "NOT_MARKED" },
      { $set: { status: outcome.status, reason: outcome.reason, distanceMetres: outcome.distanceMetres, deviceHash: hash, checkedInAt: now, updatedAt: now } },
      { returnDocument: "after", session: transaction },
    );
    if (!updatedRecord) return null;
    if (parsed.data.location) {
      await transactionData.locationEvidence.insertOne(
        { institutionId, sessionId: session._id, attendanceRecordId: updatedRecord._id, actorId: userId, evidenceType: "STUDENT_CHECK_IN", encryptedLocation: encryptLocation(parsed.data.location), accuracyMetres: parsed.data.location.accuracyMetres, createdAt: now, expiresAt: new Date(now.getTime() + 30 * 24 * 60 * 60_000) },
        { session: transaction },
      );
    }
    await transactionData.auditEvents.insertOne(
      { institutionId, actorId: userId, action: "STUDENT_CHECKED_IN", resourceType: "attendanceRecord", resourceId: updatedRecord._id, after: { status: outcome.status, reason: outcome.reason, distanceMetres: outcome.distanceMetres }, createdAt: now },
      { session: transaction },
    );
    return updatedRecord;
  });
  if (!record) return NextResponse.json({ error: "Attendance was already recorded or the session has closed." }, { status: 409 });
  return rememberDevice(NextResponse.json(outcome, { status: 201 }), device);
}

export const GET = withApiGuard(findSession, { limit: 30 });
export const POST = withApiGuard(submitCheckIn, { limit: 15 });
