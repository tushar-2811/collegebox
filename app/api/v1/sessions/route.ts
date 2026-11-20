import { NextResponse } from "next/server";
import { randomInt } from "node:crypto";
import { notifySessionOpened } from "@/lib/push/send";
import { MongoServerError, ObjectId, type ClientSession } from "mongodb";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { getDatabase, withTransaction } from "@/lib/db/mongodb";
import { collections } from "@/lib/db/models";
import { encryptLocation, encryptSecret } from "@/lib/security/location";
import { bluetoothBroadcast } from "@/lib/data/bluetooth-session";
import { BLE_SLOT_SECONDS, BLE_UUID_PREFIX, newBluetoothKey } from "@/lib/domain/bluetooth-proximity";
import { locationSchema } from "@/lib/domain/attendance";
import { findSessionConflict, sessionConflictMessage, type SessionConflict } from "@/lib/domain/session-conflicts";
import { finalizeExpiredSessions } from "@/lib/data/session-lifecycle";
import { withApiGuard } from "@/lib/security/api-guard";
import { afterResponse } from "@/lib/server/after-response";

const createSessionSchema = z.object({
  programId: z.string().refine(ObjectId.isValid),
  batchId: z.string().refine(ObjectId.isValid),
  termId: z.string().refine(ObjectId.isValid),
  classId: z.string().refine(ObjectId.isValid),
  subjectId: z.string({ error: "Choose the subject for this session." }).refine(ObjectId.isValid, "Choose the subject for this session."),
  sessionType: z.enum(["LECTURE", "LAB"], { error: "Choose whether this is a lecture or a lab." }),
  // Only for labs: one lab group, or omitted/null for a whole-class lab.
  labGroupId: z.string().refine(ObjectId.isValid).nullable().optional(),
  durationMinutes: z.number().int().min(1).max(15),
  location: locationSchema.nullable(),
  manualReason: z.string().trim().min(2).max(200).optional(),
  // Students must type the code instead of checking in from the "Class is live" card.
  requireCode: z.boolean().default(false),
  // "BLUETOOTH" from the mobile app: the teacher's phone broadcasts a rotating ID and students' phones must hear it.
  proximity: z.enum(["GPS", "BLUETOOTH"]).default("GPS"),
}).refine((input) => input.proximity === "BLUETOOTH" || input.location !== null || Boolean(input.manualReason), "A reason is required for manual attendance.")
  .refine((input) => input.sessionType === "LAB" || !input.labGroupId, { message: "Lab groups apply to labs only.", path: ["labGroupId"] });

async function uniqueCode(database: Awaited<ReturnType<typeof getDatabase>>) {
  const { attendanceSessions } = collections(database);
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const code = String(randomInt(100000, 1000000));
    const exists = await attendanceSessions.findOne({ code, state: "OPEN" });
    if (!exists) return code;
  }
  throw new Error("Could not allocate a unique attendance code.");
}

type OpenSlot = { institutionId: ObjectId; teacherId: ObjectId; batchId: ObjectId; termId: ObjectId; classId: ObjectId; labGroupId: ObjectId | null };

class OpenSessionConflict extends Error {
  constructor(readonly conflict: SessionConflict) {
    super("An attendance session is already open.");
  }
}

// Open, unexpired sessions held by this teacher or for this class, checked against the one-at-a-time rules.
async function openSessionConflict(data: ReturnType<typeof collections>, slot: OpenSlot, session?: ClientSession) {
  const open = await data.attendanceSessions.find({ institutionId: slot.institutionId, state: "OPEN", closesAt: { $gt: new Date() }, $or: [{ teacherId: slot.teacherId }, { batchId: slot.batchId, termId: slot.termId, classId: slot.classId }] }, { session, projection: { teacherId: 1, teacherName: 1, batchId: 1, termId: 1, classId: 1, className: 1, sessionType: 1, labGroupId: 1, labGroupName: 1, closesAt: 1 } }).toArray();
  const classKey = (batchId: ObjectId, termId: ObjectId, classId: ObjectId) => `${batchId}:${termId}:${classId}`;
  return findSessionConflict(
    { teacherId: slot.teacherId.toString(), classKey: classKey(slot.batchId, slot.termId, slot.classId), labGroupId: slot.labGroupId?.toString() ?? null },
    open.map((item) => ({ id: item._id.toString(), teacherId: item.teacherId.toString(), teacherName: item.teacherName, classKey: classKey(item.batchId, item.termId, item.classId), className: item.className, sessionType: item.sessionType, labGroupId: item.labGroupId?.toString() ?? null, labGroupName: item.labGroupName ?? null, closesAt: item.closesAt })),
  );
}

// The teacher's own open session is linked so they can go back to it; another teacher's is only described.
function conflictResponse(conflict: SessionConflict, timezone: string) {
  return NextResponse.json({ error: sessionConflictMessage(conflict, timezone), reason: conflict.reason, ...(conflict.reason === "TEACHER_BUSY" ? { openSessionId: conflict.session.id } : {}) }, { status: 409 });
}


async function createAttendanceSession(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in to start attendance." }, { status: 401 });
  if (user.role !== "teacher" || !user.onboardingComplete) return NextResponse.json({ error: "Only onboarded approved teachers can start a session." }, { status: 403 });
  if (!user.activeInstitutionId) return NextResponse.json({ error: "Your account is not connected to an active college." }, { status: 403 });
  const parsed = createSessionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues.find((issue) => ["subjectId", "sessionType", "labGroupId"].includes(String(issue.path[0])))?.message ?? "Check the session details." }, { status: 400 });
  const requestKey = z.uuid().safeParse(request.headers.get("idempotency-key"));
  if (!requestKey.success) return NextResponse.json({ error: "A valid request identifier is required." }, { status: 400 });

  const database = await getDatabase();
  const data = collections(database);
  const institutionId = new ObjectId(user.activeInstitutionId);
  const teacherId = new ObjectId(user.id);
  const programId = new ObjectId(parsed.data.programId);
  const batchId = new ObjectId(parsed.data.batchId);
  const termId = new ObjectId(parsed.data.termId);
  const classId = new ObjectId(parsed.data.classId);
  const subjectId = new ObjectId(parsed.data.subjectId);
  const sessionType = parsed.data.sessionType;
  const labGroupId = parsed.data.labGroupId ? new ObjectId(parsed.data.labGroupId) : null;
  const replay = await data.attendanceSessions.findOne({ institutionId, teacherId, requestKey: requestKey.data });
  if (replay) {
    if (!replay.programId.equals(programId) || !replay.batchId.equals(batchId) || !replay.termId.equals(termId) || !replay.classId.equals(classId) || !replay.subjectId?.equals(subjectId) || (replay.sessionType ?? "LECTURE") !== sessionType || String(replay.labGroupId ?? "") !== String(labGroupId ?? "") || replay.durationMinutes !== parsed.data.durationMinutes) {
      return NextResponse.json({ error: "That request identifier belongs to a different session." }, { status: 409 });
    }
    return NextResponse.json({ id: replay._id.toString(), code: replay.code, closesAt: replay.closesAt, bluetooth: bluetoothBroadcast(replay) });
  }
  // Expired sessions of any teacher must close first, or they would block this class.
  await finalizeExpiredSessions({ institutionId });
  const slot = { institutionId, teacherId, batchId, termId, classId, labGroupId };
  const timezone = (await data.institutions.findOne({ _id: institutionId }, { projection: { timezone: 1 } }))?.timezone ?? "Asia/Kolkata";
  const early = await openSessionConflict(data, slot);
  if (early) return conflictResponse(early, timezone);
  const [program, batch, term, subject] = await Promise.all([
    data.programs.findOne({ _id: programId, institutionId, status: "ACTIVE", "domains.classes._id": classId }),
    data.batches.findOne({ _id: batchId, institutionId, programId, activeTermId: termId, status: "ACTIVE" }),
    data.academicTerms.findOne({ _id: termId, institutionId, programId, status: "ACTIVE" }),
    data.subjects.findOne({ _id: subjectId, institutionId, programId, status: "ACTIVE" }),
  ]);
  const domain = program?.domains.find((candidate) => candidate.classes.some((candidateClass) => candidateClass._id.equals(classId)));
  const classOption = domain?.classes.find((candidate) => candidate._id.equals(classId));
  if (!program || !batch || !term || !domain || !classOption) return NextResponse.json({ error: "Choose an active program, batch, semester, and class from your college catalog." }, { status: 409 });
  if (!subject) return NextResponse.json({ error: "Choose an active subject from this program's catalog." }, { status: 409 });
  const labGroup = labGroupId ? classOption.labGroups?.find((group) => group._id.equals(labGroupId)) : null;
  if (labGroupId && !labGroup) return NextResponse.json({ error: "Choose a lab group that belongs to this class." }, { status: 409 });

  const now = new Date();
  const closesAt = new Date(now.getTime() + parsed.data.durationMinutes * 60_000);
  const sessionId = new ObjectId();
  const evidenceId = new ObjectId();
  const bluetooth = parsed.data.proximity === "BLUETOOTH";
  // A Bluetooth session proves proximity by radio, so no teacher location is kept for it.
  const location = bluetooth ? null : parsed.data.location;
  const bluetoothKey = bluetooth ? newBluetoothKey() : null;
  // Backstop for the class rule: one open session per class slot, where each lab group is its own slot.
  const openSlotKey = [institutionId, programId, batchId, termId, classId, labGroupId ?? "class"].join(":");

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const code = await uniqueCode(database);
    try {
      await withTransaction(async (transactionDatabase, transaction) => {
    const transactionData = collections(transactionDatabase);
    // Writing to the teacher's membership and the batch makes concurrent starts for the same teacher or class
    // conflict and retry, so the open-session check below cannot be raced.
    const teacher = await transactionData.memberships.findOneAndUpdate({ institutionId, userId: teacherId, role: "teacher", status: "APPROVED", staffProfile: { $exists: true } }, { $set: { updatedAt: new Date() } }, { session: transaction });
    const institution = await transactionData.institutions.findOne({ _id: institutionId, status: "ACTIVE", registrationStatus: "APPROVED" }, { session: transaction });
    if (!teacher || !institution) throw new Error("Attendance access is no longer active.");
    const currentBatch = await transactionData.batches.findOneAndUpdate(
      { _id: batchId, institutionId, programId, activeTermId: termId, status: "ACTIVE" },
      { $set: { updatedAt: new Date() } }, { session: transaction, returnDocument: "after" },
    );
    if (!currentBatch) throw new Error("The batch semester changed. Refresh the class options.");
    const conflict = await openSessionConflict(transactionData, slot, transaction);
    if (conflict) throw new OpenSessionConflict(conflict);
    const enrollments = await transactionData.studentEnrollments.find(
      { institutionId, programId, batchId, domainId: domain._id, classId, termId, status: "APPROVED", ...(labGroupId ? { labGroupId } : {}) },
      { session: transaction },
    ).toArray();
    const enrollmentUserIds = enrollments.map((enrollment) => enrollment.userId);
    const approvedMemberships = enrollmentUserIds.length ? await transactionData.memberships.find(
      {
        institutionId,
        userId: { $in: enrollmentUserIds },
        role: "student",
        status: "APPROVED",
        "studentProfile.programId": programId,
        "studentProfile.batchId": batchId,
        "studentProfile.termId": termId,
        "studentProfile.domainId": domain._id,
        "studentProfile.classId": classId,
      },
      { session: transaction, projection: { userId: 1, studentProfile: 1 } },
    ).toArray() : [];
    const approvedStudentIds = new Set(approvedMemberships.map((membership) => membership.userId.toString()));
    const profileMap = new Map(approvedMemberships.map((membership) => [membership.userId.toString(), membership.studentProfile]));
    const eligibleEnrollments = enrollments.filter((enrollment) => approvedStudentIds.has(enrollment.userId.toString()));
    if (location) await transactionData.locationEvidence.insertOne(
      { _id: evidenceId, institutionId, sessionId, actorId: teacherId, evidenceType: "TEACHER_ANCHOR", encryptedLocation: encryptLocation(location), accuracyMetres: location.accuracyMetres, createdAt: now, expiresAt: new Date(now.getTime() + 30 * 24 * 60 * 60_000) },
      { session: transaction },
    );
    await transactionData.attendanceSessions.insertOne(
      { _id: sessionId, institutionId, programId, programName: program.name, batchId, batchLabel: batch.label, termId, termName: term.name, domainId: domain._id, domainName: domain.name, classId, className: classOption.name, classCode: classOption.code, subjectId, subjectName: subject.name, subjectCode: subject.code, sessionType, labGroupId, labGroupName: labGroup?.name ?? null, teacherId, teacherName: user.name, teacherLocationEvidenceId: location ? evidenceId : null, locationMode: bluetooth ? "BLUETOOTH" : location ? "GPS" : "MANUAL", ...(bluetoothKey ? { bluetoothKey: encryptSecret(bluetoothKey) } : {}), manualReason: bluetooth ? null : parsed.data.manualReason ?? null, requestKey: requestKey.data, openSlotKey, code, state: "OPEN", durationMinutes: parsed.data.durationMinutes, requireCode: parsed.data.requireCode, openedAt: now, closesAt, createdAt: now, updatedAt: now },
      { session: transaction },
    );
    if (eligibleEnrollments.length > 0) {
      await transactionData.attendanceRecords.insertMany(
        eligibleEnrollments.map((enrollment) => ({ institutionId, sessionId, studentId: enrollment.userId, enrollmentId: enrollment._id, studentName: profileMap.get(enrollment.userId.toString())?.fullName ?? "Student", rollNumber: profileMap.get(enrollment.userId.toString())?.rollNumber ?? "", status: "NOT_MARKED" as const, createdAt: now, updatedAt: now })),
        { ordered: false, session: transaction },
      );
    }
    await transactionData.auditEvents.insertOne(
      { institutionId, actorId: teacherId, action: "ATTENDANCE_SESSION_STARTED", resourceType: "attendanceSession", resourceId: sessionId, createdAt: now },
      { session: transaction },
    );
    return true;
      });
      // Tell the students on the roster, after responding so starting attendance stays instant. A failure here never
      // affects the session.
      afterResponse(() => notifySessionOpened(database, institutionId, sessionId, teacherId), "Attendance notifications failed");
      return NextResponse.json({ id: sessionId.toString(), code, closesAt, ...(bluetoothKey ? { bluetooth: { key: bluetoothKey, slotSeconds: BLE_SLOT_SECONDS, uuidPrefix: BLE_UUID_PREFIX } } : {}) }, { status: 201 });
    } catch (error) {
      if (error instanceof OpenSessionConflict) {
        // A concurrent retry of this same request may have created the session that now "conflicts".
        const existing = await data.attendanceSessions.findOne({ institutionId, teacherId, requestKey: requestKey.data });
        if (existing) return NextResponse.json({ id: existing._id.toString(), code: existing.code, closesAt: existing.closesAt, bluetooth: bluetoothBroadcast(existing) });
        return conflictResponse(error.conflict, timezone);
      }
      if (!(error instanceof MongoServerError) || error.code !== 11000) {
        return NextResponse.json({ error: "Session could not be created. Check your access and try again." }, { status: 503 });
      }
      const existing = await data.attendanceSessions.findOne({ institutionId, teacherId, requestKey: requestKey.data });
      if (existing) return NextResponse.json({ id: existing._id.toString(), code: existing.code, closesAt: existing.closesAt, bluetooth: bluetoothBroadcast(existing) });
      const raced = await openSessionConflict(data, slot);
      if (raced) return conflictResponse(raced, timezone);
    }
  }
  return NextResponse.json({ error: "Could not allocate a session code. Please try again." }, { status: 503 });
}

export const POST = withApiGuard(createAttendanceSession, { limit: 15 });
