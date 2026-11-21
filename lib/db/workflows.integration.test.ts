import { join } from "node:path";
import { tmpdir } from "node:os";
import { AsyncLocalStorage } from "node:async_hooks";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import { MongoClient, ObjectId, type Db } from "mongodb";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { AppUser } from "@/lib/auth/session";

const state = vi.hoisted(() => ({ database: null as Db | null, client: null as MongoClient | null, user: null as AppUser | null }));
// Lets sessions store a classroom location (encrypted at rest); read when the env module loads, so set before imports.
vi.hoisted(() => { process.env.LOCATION_ENCRYPTION_KEY ??= "test-location-key-".repeat(3); });
vi.mock("server-only", () => ({}));
// Web push is replaced so tests see exactly what would be sent, without contacting browser push services.
const pushes = vi.hoisted(() => ({ sent: [] as { endpoint: string; payload: string; options: Record<string, unknown> }[], failFor: new Map<string, number>() }));
vi.mock("web-push", () => ({ default: { setVapidDetails: vi.fn(), sendNotification: vi.fn(async (subscription: { endpoint: string }, payload: string, options: Record<string, unknown>) => {
  const status = pushes.failFor.get(subscription.endpoint);
  if (status) throw Object.assign(new Error("push failed"), { statusCode: status });
  pushes.sent.push({ endpoint: subscription.endpoint, payload, options });
  return { statusCode: 201 };
}) } }));
const sessionCookies = vi.hoisted(() => [] as { token: string; expiresIn: number }[]);
vi.mock("@/lib/firebase/admin", () => ({ getFirebaseAdminAuth: () => ({ createSessionCookie: vi.fn(async (token: string, options: { expiresIn: number }) => { sessionCookies.push({ token, expiresIn: options.expiresIn }); return "session-cookie-value"; }) }) }));
vi.mock("@/lib/auth/session", async (original) => ({ ...await original<typeof import("@/lib/auth/session")>(), getCurrentUser: vi.fn(async () => requestUsers.getStore() ?? state.user) }));
vi.mock("@/lib/db/mongodb", () => ({
  getDatabase: vi.fn(async () => state.database!),
  withTransaction: vi.fn(async (work) => {
    const session = state.client!.startSession();
    try { return await session.withTransaction(() => work(state.database!, session)); }
    finally { await session.endSession(); }
  }),
}));

import { collections, collectionNames } from "@/lib/db/models";
import { collectionValidators, managedIndexes } from "@/lib/db/schema";
import { finalizeSession } from "@/lib/data/session-lifecycle";
import { getAttendanceExportCount, iterateAttendanceExportRows } from "@/lib/data/exports";
import { POST as startSession } from "@/app/api/v1/sessions/route";
import { POST as checkIn } from "@/app/api/v1/check-ins/route";
import { PATCH as updateMembership } from "@/app/api/v1/staff-memberships/[id]/route";
import { POST as advanceBatch } from "@/app/api/v1/batches/[id]/advance/route";
import { POST as importRoster } from "@/app/api/v1/student-invites/route";
import { POST as importTeachers } from "@/app/api/v1/teacher-invites/route";
import { GET as studentIdToken } from "@/app/api/v1/student-id/token/route";
import { getStudentIdCard, verifyStudentId } from "@/lib/data/student-id";
import { POST as requestProfileCorrection } from "@/app/api/v1/profile-corrections/route";
import { PATCH as decideProfileCorrection } from "@/app/api/v1/profile-corrections/[id]/route";
import { listMyCorrections, listPendingCorrections } from "@/lib/data/profile-corrections";
import { bleSlot, bleUuidForSlot } from "@/lib/domain/bluetooth-proximity";
import { GET as sessionDetail } from "@/app/api/v1/sessions/[id]/route";
import { POST as bulkInvites } from "@/app/api/v1/staff-invites/bulk/route";
import { POST as bulkAdvance } from "@/app/api/v1/batches/advance/route";
import { POST as completeStaff } from "@/app/api/v1/staff-onboarding/route";
import { NotInvitedError } from "@/lib/auth/access";
import { GET as finalizeDue } from "@/app/api/v1/cron/finalize-sessions/route";
import { upsertUserFromFirebase } from "@/lib/auth/session";
import type { DecodedIdToken } from "firebase-admin/auth";
import { POST as issueInvite } from "@/app/api/v1/staff-invites/route";
import { POST as completeStudent } from "@/app/api/v1/student-onboarding/route";
import { POST as createInternalCollege } from "@/app/api/v1/internal/colleges/route";
import { POST as requestRegularization } from "@/app/api/v1/regularization-requests/route";
import { PATCH as decideRegularization } from "@/app/api/v1/regularization-requests/[id]/route";
import { PATCH as reviewRecord } from "@/app/api/v1/attendance-records/[id]/route";
import { GET as studentSemesterDownload } from "@/app/api/v1/reports/student-semester/route";
import { GET as classSemesterDownload } from "@/app/api/v1/reports/class-semester/route";
import { GET as registerDownload } from "@/app/api/v1/reports/register/route";
import { GET as exportAttendance } from "@/app/api/v1/exports/attendance/route";
import { POST as manageLabGroups } from "@/app/api/v1/lab-groups/route";
import { POST as teacherRegularize } from "@/app/api/v1/attendance-records/regularize/route";
import { POST as decideMany } from "@/app/api/v1/regularization-requests/decide/route";
import { DELETE as deleteSession, GET as readSession, PATCH as updateSession } from "@/app/api/v1/sessions/[id]/route";
import { collegePilotDetail, pilotHealth, pilotOverview } from "@/lib/data/pilot-metrics";
import { recordError } from "@/lib/monitoring/errors";
import { POST as funnelEvent } from "@/app/api/v1/funnel-events/route";
import { GET as liveClasses } from "@/app/api/v1/check-ins/live/route";
import { GET as studentQuickLook } from "@/app/api/v1/sessions/[id]/students/[studentId]/route";
import { GET as lowAttendanceDownload } from "@/app/api/v1/reports/low-attendance/route";
import { GET as deviceStatus, POST as reportDevice } from "@/app/api/v1/devices/route";
import { notifySessionOpened, sessionOpenedNotice } from "@/lib/push/send";
import { studentPhoneSummary } from "@/lib/data/device-summary";
import { POST as markPresentInSession } from "@/app/api/v1/sessions/[id]/mark-present/route";
import { GET as mobileStudentHome } from "@/app/api/v1/mobile/student-home/route";
import { GET as mobileStudentHistory } from "@/app/api/v1/mobile/student-history/route";
import { GET as mobileStudentRegularize } from "@/app/api/v1/mobile/student-regularize/route";
import { GET as mobileTeacherHome } from "@/app/api/v1/mobile/teacher-home/route";
import { GET as mobileTeacherSessions } from "@/app/api/v1/mobile/teacher-sessions/route";
import { GET as mobileTeacherRequests } from "@/app/api/v1/mobile/teacher-requests/route";
import { GET as mobileTeacherReports } from "@/app/api/v1/mobile/teacher-reports/route";
import { GET as mobileOnboarding } from "@/app/api/v1/mobile/onboarding/route";
import { GET as mobileWebSession } from "@/app/api/v1/mobile/web-session/route";
import { PATCH as updateCollegeSettings } from "@/app/api/v1/institution-settings/route";
import { getStudentMonth } from "@/lib/data/student-calendar";
import { getClassSemesterReport } from "@/lib/data/teacher-register";
import { getStudentSemesterReport } from "@/lib/data/student-report";
import { getTeacherOpenSession } from "@/lib/data/teacher-open-session";
import { getStudentSemesterClasses } from "@/lib/data/student-classes";
import { getStudentAttendance, getTeacherRecentClasses, getTeacherSessionList, getTeacherToday } from "@/lib/data/live";
import { encodeKey, getTeacherRegister } from "@/lib/data/teacher-register";
import ExcelJS from "exceljs";

const requestUsers = new AsyncLocalStorage<AppUser>();

const institutionId = new ObjectId();
const foreignInstitutionId = new ObjectId();
const programId = new ObjectId();
const batchId = new ObjectId();
const domainId = new ObjectId();
const classId = new ObjectId();
const termId = new ObjectId();
const nextTermId = new ObjectId();
const subjectId = new ObjectId();
const foreignProgramSubjectId = new ObjectId();
const teacherId = new ObjectId();
const studentId = new ObjectId();
const pendingId = new ObjectId();
const adminId = new ObjectId();
let replica: MongoMemoryReplSet;

function actor(id: ObjectId, role: AppUser["role"], institution = institutionId): AppUser {
  return { id: id.toString(), firebaseUid: id.toString(), email: `${id}@test.example`, name: "Test User", avatarUrl: null, role, onboardingComplete: true, activeInstitutionId: institution.toString(), membershipStatus: "APPROVED", authenticatedAt: Date.now() };
}

function request(path: string, method: string, body: unknown, key?: string) {
  return new Request(`https://collegebox.test${path}`, { method, headers: { origin: "https://collegebox.test", "content-type": "application/json", ...(key ? { "idempotency-key": key } : {}) }, body: JSON.stringify(body) });
}

async function absentRecord() {
  const session = await (await createSession()).json();
  await finalizeSession({ institutionId, sessionId: new ObjectId(session.id), actorId: teacherId });
  const record = await collections(state.database!).attendanceRecords.findOne({ institutionId, sessionId: new ObjectId(session.id), studentId });
  expect(record?.status).toBe("ABSENT");
  return record!;
}

// The latest request for a record, as { id, attempt }, matching what a single-record request used to return.
async function latestRequest(recordId: ObjectId) {
  const found = await collections(state.database!).regularizationRequests.find({ recordId }).sort({ attempt: -1 }).limit(1).next();
  return { id: found!._id.toString(), attempt: found!.attempt };
}

function raise(recordId: ObjectId, reason = "I was in class but my phone battery died.") {
  return requestUsers.run(actor(studentId, "student"), () => requestRegularization(request("/api/v1/regularization-requests", "POST", { recordId: recordId.toString(), reason })));
}

function decide(id: string, body: unknown, user = actor(teacherId, "teacher")) {
  return requestUsers.run(user, () => decideRegularization(request(`/api/v1/regularization-requests/${id}`, "PATCH", body), { params: Promise.resolve({ id }) }));
}

// Tests can't send a teacher's GPS reading (it needs the location key), so sessions start with a manual reason and are
// then treated as location sessions, which students check in to. Pass { manual: true } to keep manual attendance.
async function createSession(key = crypto.randomUUID(), { manual = false, ...overrides }: Record<string, unknown> = {}) {
  const response = await startSession(request("/api/v1/sessions", "POST", { programId: programId.toString(), batchId: batchId.toString(), termId: termId.toString(), classId: classId.toString(), subjectId: subjectId.toString(), sessionType: "LECTURE", durationMinutes: 5, location: null, manualReason: "Classroom GPS unavailable", ...overrides }, key));
  const body = (await response.clone().json().catch(() => null)) as { id?: string } | null;
  if (!manual && body?.id) await collections(state.database!).attendanceSessions.updateOne({ _id: new ObjectId(body.id) }, { $set: { locationMode: "GPS" } });
  return response;
}

describe("isolated MongoDB workflows", () => {
  beforeAll(async () => {
    vi.stubEnv("APP_BASE_URL", "https://collegebox.test");
    replica = await MongoMemoryReplSet.create({ binary: { version: "8.0.15", downloadDir: join(tmpdir(), "collegebox-mongodb-binaries") }, replSet: { count: 1 } });
    state.client = await new MongoClient(replica.getUri(), { maxPoolSize: 10 }).connect();
    state.database = state.client.db("collegebox_integration");
    for (const name of collectionNames) await state.database.createCollection(name, { validator: { $jsonSchema: collectionValidators[name] }, validationLevel: "strict", validationAction: "error" });
    for (const index of managedIndexes) await state.database.collection(index.collection).createIndex(index.key, index.options);
  }, 120_000);

  afterAll(async () => { await state.client?.close(); await replica?.stop(); vi.unstubAllEnvs(); });

  beforeEach(async () => {
    for (const name of collectionNames) await state.database!.collection(name).deleteMany({});
    const data = collections(state.database!);
    const now = new Date();
    await data.institutions.insertMany([
      { _id: institutionId, name: "College A", slug: "college-a", timezone: "Asia/Kolkata", registrationStatus: "APPROVED", status: "ACTIVE", createdAt: now, updatedAt: now },
      { _id: foreignInstitutionId, name: "College B", slug: "college-b", timezone: "Asia/Kolkata", registrationStatus: "APPROVED", status: "ACTIVE", createdAt: now, updatedAt: now },
    ]);
    await data.programs.insertOne({ _id: programId, institutionId, name: "Engineering", normalizedName: "engineering", durationYears: 4, domains: [{ _id: domainId, name: "Computer Science", normalizedName: "computer science", code: "CS", classes: [{ _id: classId, name: "CS-1", normalizedName: "cs-1", code: "CS-1" }] }], status: "ACTIVE", createdAt: now, updatedAt: now });
    await data.academicTerms.insertMany([
      { _id: termId, institutionId, programId, sequenceNumber: 1, name: "Semester 1", normalizedName: "semester 1", status: "ACTIVE", createdAt: now, updatedAt: now },
      { _id: nextTermId, institutionId, programId, sequenceNumber: 2, name: "Semester 2", normalizedName: "semester 2", status: "ACTIVE", createdAt: now, updatedAt: now },
    ]);
    await data.subjects.insertMany([
      { _id: subjectId, institutionId, programId, code: "OS-2212", name: "Operating Systems", status: "ACTIVE", createdAt: now, updatedAt: now },
      { _id: foreignProgramSubjectId, institutionId, programId: new ObjectId(), code: "MKT-101", name: "Marketing", status: "ACTIVE", createdAt: now, updatedAt: now },
    ]);
    await data.batches.insertOne({ _id: batchId, institutionId, programId, label: "2026-2030", startYear: 2026, endYear: 2030, activeTermId: termId, status: "ACTIVE", createdAt: now, updatedAt: now });
    await data.users.insertMany([teacherId, studentId, pendingId, adminId].map((id) => ({ _id: id, firebaseUid: id.toString(), email: `${id}@test.example`, normalizedEmail: `${id}@test.example`, displayName: "Test User", activeInstitutionId: institutionId, status: "ACTIVE" as const, createdAt: now, updatedAt: now, lastLoginAt: now })));
    await data.memberships.insertMany([
      { institutionId, userId: teacherId, role: "teacher", status: "APPROVED", staffProfile: { fullName: "Teacher", designation: "Professor", employeeId: null, phoneNumber: null }, createdAt: now, updatedAt: now },
      { institutionId, userId: adminId, role: "admin", status: "APPROVED", staffProfile: { fullName: "Admin", designation: "Administrator", employeeId: null, phoneNumber: null }, createdAt: now, updatedAt: now },
      ...[studentId, pendingId].map((id, index) => ({ institutionId, userId: id, role: "student" as const, status: index ? "PENDING" as const : "APPROVED" as const, studentProfile: { fullName: `Student ${index}`, dateOfBirth: new Date("2000-01-01"), gender: null, rollNumber: `R${index}`, normalizedRollNumber: `r${index}`, programId, batchId, domainId, classId, termId }, createdAt: now, updatedAt: now })),
    ]);
    await data.studentEnrollments.insertMany([studentId, pendingId].map((id, index) => ({ institutionId, userId: id, programId, batchId, domainId, classId, termId, status: index ? "PENDING" as const : "APPROVED" as const, createdAt: now, updatedAt: now })));
    state.user = actor(teacherId, "teacher");
  });

  it("returns one session for concurrent retries and snapshots only approved students", async () => {
    const key = crypto.randomUUID();
    const responses = await Promise.all(Array.from({ length: 4 }, () => createSession(key)));
    expect(responses.every((response) => response.ok)).toBe(true);
    const results = await Promise.all(responses.map((response) => response.json()));
    expect(new Set(results.map((result) => result.id)).size).toBe(1);
    const data = collections(state.database!);
    expect(await data.attendanceSessions.countDocuments({ institutionId })).toBe(1);
    const records = await data.attendanceRecords.find({ institutionId }).toArray();
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({ studentName: "Student 0", rollNumber: "R0", status: "NOT_MARKED" });
  });

  it("prevents competing overlapping sessions even with different request identifiers", async () => {
    const responses = await Promise.all([createSession(), createSession()]);
    expect(responses.map((response) => response.status).sort()).toEqual([201, 409]);
    expect(await collections(state.database!).attendanceSessions.countDocuments({ institutionId })).toBe(1);
  });

  it("approves a student and enrollment together without cross-college access", async () => {
    const membership = await collections(state.database!).memberships.findOne({ institutionId, userId: pendingId });
    state.user = actor(adminId, "admin", foreignInstitutionId);
    expect((await updateMembership(request("/api/v1/staff-memberships/test", "PATCH", { action: "approve" }), { params: Promise.resolve({ id: membership!._id.toString() }) })).status).toBe(404);
    state.user = actor(adminId, "admin");
    expect((await updateMembership(request("/api/v1/staff-memberships/test", "PATCH", { action: "approve" }), { params: Promise.resolve({ id: membership!._id.toString() }) })).status).toBe(200);
    expect((await collections(state.database!).studentEnrollments.findOne({ institutionId, userId: pendingId }))?.status).toBe("APPROVED");
  });

  it("sends a check-in whose location looks faked to the teacher instead of verifying it", async () => {
    const at = new Date().toISOString();
    const classroom = { latitude: 28.6139, longitude: 77.209, accuracyMetres: 12, capturedAt: at };
    const session = await (await createSession(undefined, { location: classroom, manualReason: undefined })).json();
    state.user = actor(studentId, "student");
    // Right next to the teacher, but more precise than a phone manages indoors and frozen in place: a fake-GPS app.
    const response = await checkIn(request("/api/v1/check-ins", "POST", { code: session.code, location: { ...classroom, latitude: 28.61391, accuracyMetres: 1 }, signals: { readings: 6, distinctPositions: 1, constantAccuracy: true, bestAccuracyMetres: 1, maxJumpMetres: 0, spanMs: 6000 } }));
    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({ status: "PRESENT_UNVERIFIED", reason: "LOCATION_SUSPICIOUS" });
    expect(await collections(state.database!).funnelCounters.findOne({ institutionId, event: "check_in_failed", reason: "fake_location_too_precise" })).toMatchObject({ count: 1 });
  });

  it("tells a student who taps a late notification that the class has closed, and how long ago", async () => {
    const session = await (await createSession()).json();
    await collections(state.database!).attendanceSessions.updateOne({ _id: new ObjectId(session.id) }, { $set: { closesAt: new Date(Date.now() - 3 * 60_000) } });
    state.user = actor(studentId, "student");
    const response = await checkIn(request("/api/v1/check-ins", "POST", { sessionId: session.id, location: null }));
    expect(response.status).toBe(410);
    expect(await response.json()).toMatchObject({ code: "SESSION_CLOSED", error: "Attendance for this class closed 3 min ago." });
  });

  it("rejects repeated check-in and finalizes missed students exactly once", async () => {
    const session = await (await createSession()).json();
    state.user = actor(studentId, "student");
    expect((await checkIn(request("/api/v1/check-ins", "POST", { code: session.code, location: null }))).status).toBe(201);
    expect((await checkIn(request("/api/v1/check-ins", "POST", { code: session.code, location: null }))).status).toBe(409);
    await collections(state.database!).attendanceSessions.updateOne({ _id: new ObjectId(session.id) }, { $set: { closesAt: new Date(Date.now() - 1000) } });
    expect(await finalizeSession({ institutionId, sessionId: new ObjectId(session.id), expiredOnly: true })).toBe(true);
    expect(await finalizeSession({ institutionId, sessionId: new ObjectId(session.id), expiredOnly: true })).toBe(false);
    expect(await collections(state.database!).auditEvents.countDocuments({ action: "ATTENDANCE_SESSION_EXPIRED" })).toBe(1);
    expect((await collections(state.database!).attendanceRecords.findOne({ institutionId, studentId }))?.status).toBe("PRESENT_UNVERIFIED");
  });

  it("serializes check-in against close without leaving unmarked records", async () => {
    const session = await (await createSession()).json();
    state.user = actor(studentId, "student");
    await Promise.all([checkIn(request("/api/v1/check-ins", "POST", { code: session.code, location: null })), finalizeSession({ institutionId, sessionId: new ObjectId(session.id), actorId: teacherId })]);
    const data = collections(state.database!);
    expect((await data.attendanceSessions.findOne({ _id: new ObjectId(session.id) }))?.state).toBe("CLOSED");
    expect(["ABSENT", "PRESENT_UNVERIFIED"]).toContain((await data.attendanceRecords.findOne({ institutionId, studentId }))?.status);
    expect(await data.attendanceRecords.countDocuments({ institutionId, status: "NOT_MARKED" })).toBe(0);
  });

  it("advances profiles and new enrollments while preserving the old term", async () => {
    state.user = actor(adminId, "admin");
    const response = await advanceBatch(request(`/api/v1/batches/${batchId}/advance`, "POST", { termId: nextTermId.toString() }), { params: Promise.resolve({ id: batchId.toString() }) });
    expect(response.status).toBe(200);
    const data = collections(state.database!);
    expect((await data.batches.findOne({ _id: batchId }))?.activeTermId).toEqual(nextTermId);
    expect((await data.memberships.findOne({ userId: studentId }))?.studentProfile?.termId).toEqual(nextTermId);
    expect(await data.studentEnrollments.countDocuments({ userId: studentId })).toBe(2);
    expect((await data.studentEnrollments.findOne({ userId: pendingId, termId: nextTermId }))?.status).toBe("PENDING");
  });

  it("exports beyond 10,000 rows and excludes another teacher and college", async () => {
    const session = await (await createSession()).json();
    await finalizeSession({ institutionId, sessionId: new ObjectId(session.id), actorId: teacherId });
    const data = collections(state.database!);
    const enrollmentId = (await data.studentEnrollments.findOne({ institutionId, userId: studentId }))!._id;
    const now = new Date();
    await data.attendanceRecords.insertMany(Array.from({ length: 10_000 }, () => ({ institutionId, sessionId: new ObjectId(session.id), studentId: new ObjectId(), enrollmentId, studentName: "Historical student", rollNumber: "Historical", status: "ABSENT" as const, createdAt: now, updatedAt: now })));
    const teacher = actor(teacherId, "teacher");
    expect(await getAttendanceExportCount(teacher)).toBe(10_001);
    let exported = 0;
    for await (const row of iterateAttendanceExportRows(teacher)) { expect(row[7]).toBe("Operating Systems (OS-2212)"); expect(row[8]).toBe("Lecture"); expect(row[11]).toBe("ABSENT"); exported += 1; }
    expect(exported).toBe(10_001);
    expect(await getAttendanceExportCount(actor(new ObjectId(), "teacher"))).toBe(0);
    expect(await getAttendanceExportCount(actor(teacherId, "teacher", foreignInstitutionId))).toBe(0);
  }, 30_000);

  it("honors institution suspension and prevents self-reactivation", async () => {
    const data = collections(state.database!);
    const token = { uid: studentId.toString(), email: `${studentId}@test.example`, email_verified: true, auth_time: Math.floor(Date.now() / 1000) } as DecodedIdToken;
    await data.institutions.updateOne({ _id: institutionId }, { $set: { status: "INACTIVE" } });
    const suspended = await upsertUserFromFirebase(token);
    expect(suspended.onboardingComplete).toBe(false);
    expect(suspended.activeInstitutionId).toBeNull();
    await data.institutions.updateOne({ _id: institutionId }, { $set: { status: "ACTIVE" } });
    await data.memberships.updateOne({ institutionId, userId: studentId }, { $set: { status: "DEACTIVATED" } });
    state.user = await upsertUserFromFirebase(token);
    expect(state.user.membershipStatus).toBe("DEACTIVATED");
    expect((await data.memberships.findOne({ institutionId, userId: studentId }))?.status).toBe("DEACTIVATED");
  });

  it("finalizes due sessions without a browser using an authenticated scheduler", async () => {
    const session = await (await createSession()).json();
    const data = collections(state.database!);
    await data.attendanceSessions.updateOne({ _id: new ObjectId(session.id) }, { $set: { closesAt: new Date(Date.now() - 1000) } });
    vi.stubEnv("CRON_SECRET", "test-secret-".repeat(4));
    expect((await finalizeDue(new Request("https://collegebox.test/api/v1/cron/finalize-sessions"))).status).toBe(401);
    const authorized = () => new Request("https://collegebox.test/api/v1/cron/finalize-sessions", { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } });
    expect((await finalizeDue(authorized())).status).toBe(200);
    expect((await finalizeDue(authorized())).status).toBe(200);
    expect((await data.attendanceRecords.findOne({ institutionId, studentId }))?.status).toBe("ABSENT");
    expect(await data.auditEvents.countDocuments({ action: "ATTENDANCE_SESSION_EXPIRED" })).toBe(1);
  });

  it("accepts 300 concurrent eligible check-ins without losing or duplicating records", async () => {
    const data = collections(state.database!);
    const now = new Date();
    const ids = Array.from({ length: 299 }, () => new ObjectId());
    await data.memberships.insertMany(ids.map((id, index) => ({ institutionId, userId: id, role: "student" as const, status: "APPROVED" as const, studentProfile: { fullName: `Load student ${index}`, dateOfBirth: new Date("2000-01-01"), gender: null, rollNumber: `LOAD-${index}`, normalizedRollNumber: `load-${index}`, programId, batchId, domainId, classId, termId }, createdAt: now, updatedAt: now })));
    await data.studentEnrollments.insertMany(ids.map((id) => ({ institutionId, userId: id, programId, batchId, domainId, classId, termId, status: "APPROVED" as const, createdAt: now, updatedAt: now })));
    const session = await (await createSession()).json();
    const started = Date.now();
    const responses = await Promise.all([studentId, ...ids].map((id) => requestUsers.run(actor(id, "student"), () => checkIn(request("/api/v1/check-ins", "POST", { code: session.code, location: null })))));
    expect(responses.every((response) => response.status === 201)).toBe(true);
    expect(await data.attendanceRecords.countDocuments({ institutionId, sessionId: new ObjectId(session.id), status: "PRESENT_UNVERIFIED" })).toBe(300);
    expect(await data.auditEvents.countDocuments({ institutionId, action: "STUDENT_CHECKED_IN" })).toBe(300);
    console.info(`Isolated 300-student check-in burst completed in ${Date.now() - started}ms; this is not a production latency benchmark.`);
  }, 120_000);

  it("onboards an invited student using only the verified roster placement", async () => {
    state.user = actor(adminId, "admin");
    const invitedId = new ObjectId();
    const email = `${invitedId}@test.example`;
    const response = await issueInvite(request("/api/v1/staff-invites", "POST", { email, role: "student", sendEmail: false, studentPlacement: { fullName: "Verified Roster Student", rollNumber: "NEW-001", enrollmentNumber: "EN-001", programId: programId.toString(), batchId: batchId.toString(), domainId: domainId.toString(), classId: classId.toString() } }));
    expect(response.status).toBe(201);
    const invitation = await response.json();
    const token = new URL(invitation.inviteUrl).pathname.split("/").pop()!;
    state.user = await upsertUserFromFirebase({ uid: invitedId.toString(), email, email_verified: true, auth_time: Math.floor(Date.now() / 1000) } as DecodedIdToken, token);
    expect(state.user.studentInviteId).toBe(invitation.invite.id);
    expect(state.user.onboardingComplete).toBe(false);
    expect((await completeStudent(request("/api/v1/student-onboarding", "POST", { dateOfBirth: "2000-01-01", classId: new ObjectId().toString() }))).status).toBe(400);
    expect((await completeStudent(request("/api/v1/student-onboarding", "POST", { dateOfBirth: "2000-01-01", gender: "prefer-not" }))).status).toBe(200);
    const member = await collections(state.database!).memberships.findOne({ institutionId, userId: new ObjectId(state.user.id) });
    expect(member?.studentProfile).toMatchObject({ fullName: "Verified Roster Student", rollNumber: "NEW-001", enrollmentNumber: "EN-001", normalizedEnrollmentNumber: "en-001", classId, termId });
    expect((await collections(state.database!).studentEnrollments.findOne({ institutionId, userId: new ObjectId(state.user.id) }))?.status).toBe("APPROVED");
  });

  it("refuses sign-in for a Google account no college invited, without creating a user", async () => {
    const data = collections(state.database!);
    const strangerId = new ObjectId();
    const email = `${strangerId}@stranger.example`;
    const token = { uid: strangerId.toString(), email, email_verified: true, auth_time: Math.floor(Date.now() / 1000) } as DecodedIdToken;
    await expect(upsertUserFromFirebase(token)).rejects.toBeInstanceOf(NotInvitedError);
    expect(await data.users.countDocuments({ normalizedEmail: email })).toBe(0);
    // An open invitation lets the same account in, even before it is accepted.
    state.user = actor(adminId, "admin");
    expect((await issueInvite(request("/api/v1/staff-invites", "POST", { email, role: "student", sendEmail: false, studentPlacement: { fullName: "Invited Later", rollNumber: "NEW-009", enrollmentNumber: "EN-009", programId: programId.toString(), batchId: batchId.toString(), domainId: domainId.toString(), classId: classId.toString() } }))).status).toBe(201);
    expect((await upsertUserFromFirebase(token)).email).toBe(email);
    // A pre-provisioned operator account signs in by email and takes over the placeholder uid.
    const operatorEmail = "operator@collegebox.example";
    const now = new Date();
    const { insertedId } = await data.users.insertOne({ firebaseUid: `pending:${operatorEmail}`, email: operatorEmail, normalizedEmail: operatorEmail, displayName: "operator", avatarUrl: null, activeInstitutionId: null, status: "ACTIVE", lastLoginAt: now, createdAt: now, updatedAt: now });
    await data.platformOperators.insertOne({ userId: insertedId, status: "ACTIVE", createdAt: now, updatedAt: now });
    const operator = await upsertUserFromFirebase({ ...token, uid: "google-operator-uid", email: operatorEmail });
    expect(operator.isPlatformOperator).toBe(true);
    expect((await data.users.findOne({ _id: insertedId }))?.firebaseUid).toBe("google-operator-uid");
  });

  it("imports an Excel roster with enrollment numbers and lab groups, flagging taken enrollment numbers", async () => {
    const data = collections(state.database!);
    await data.programs.updateOne({ _id: programId, "domains._id": domainId }, { $set: { "domains.$.classes.$[class].labGroups": [{ _id: new ObjectId(), name: "Group 1", code: "G1" }] } }, { arrayFilters: [{ "class._id": classId }] });
    await data.memberships.updateOne({ institutionId, userId: studentId }, { $set: { "studentProfile.enrollmentNumber": "EN-TAKEN", "studentProfile.normalizedEnrollmentNumber": "en-taken" } });
    async function roster(rows: string[][]) {
      const book = new ExcelJS.Workbook();
      const sheet = book.addWorksheet("Students");
      sheet.addRow(["Roll number", "Enrollment number", "Full name", "Email", "Lab group"]);
      for (const row of rows) sheet.addRow(row);
      return Buffer.from(await book.xlsx.writeBuffer()).toString("base64");
    }
    const placement = { programId: programId.toString(), batchId: batchId.toString(), domainId: domainId.toString(), classId: classId.toString() };
    state.user = actor(adminId, "admin");
    const conflicted = await (await importRoster(request("/api/v1/student-invites", "POST", { ...placement, fileBase64: await roster([["X-1", "en-taken", "Taken Number", "taken@test.example", ""]]) }))).json();
    expect(conflicted.rows[0].status).toBe("ENROLLMENT_CONFLICT");
    const fileBase64 = await roster([["X-2", "2024CSE0002", "Asha Verma", "Asha@Test.example", "g1"]]);
    const preview = await (await importRoster(request("/api/v1/student-invites", "POST", { ...placement, fileBase64 }))).json();
    expect(preview).toMatchObject({ ready: 1, rows: [{ rollNumber: "X-2", enrollmentNumber: "2024CSE0002", email: "asha@test.example", labGroup: "G1", status: "READY" }] });
    const imported = await importRoster(request("/api/v1/student-invites", "POST", { ...placement, fileBase64, dryRun: false, rosterConfirmed: true, sendEmail: false }));
    expect(imported.status).toBe(200);
    const links = new ExcelJS.Workbook();
    await links.xlsx.load(Buffer.from((await imported.json()).linksWorkbook, "base64") as unknown as ArrayBuffer);
    const linkRow = links.worksheets[0].getRow(2);
    expect([linkRow.getCell(1).text, linkRow.getCell(2).text, linkRow.getCell(4).text]).toEqual(["X-2", "2024CSE0002", "asha@test.example"]);
    expect(linkRow.getCell(5).text).toMatch(/\/invite\/[A-Za-z0-9_-]+$/);
    const invite = await data.staffInvites.findOne({ institutionId, normalizedEmail: "asha@test.example", status: "ACTIVE" });
    expect(invite?.studentPlacement).toMatchObject({ fullName: "Asha Verma", rollNumber: "X-2", enrollmentNumber: "2024CSE0002", normalizedEnrollmentNumber: "2024cse0002" });
    expect(invite?.studentPlacement?.labGroupId).toBeInstanceOf(ObjectId);
    expect((await importRoster(request("/api/v1/student-invites", "POST", { ...placement, fileBase64: Buffer.from("fullName,email,rollNumber").toString("base64") }))).status).toBe(400);
  });

  it("invites teachers from an Excel sheet and prefills their onboarding with a fixed employee ID", async () => {
    const data = collections(state.database!);
    await data.memberships.updateOne({ institutionId, userId: teacherId }, { $set: { "staffProfile.employeeId": "EMP-TAKEN" } });
    async function sheet(rows: string[][]) {
      const book = new ExcelJS.Workbook();
      const page = book.addWorksheet("Teachers");
      page.addRow(["Full name", "Employee ID", "Phone number", "Email", "Designation"]);
      for (const row of rows) page.addRow(row);
      return Buffer.from(await book.xlsx.writeBuffer()).toString("base64");
    }
    state.user = actor(adminId, "admin");
    const conflicts = await (await importTeachers(request("/api/v1/teacher-invites", "POST", { fileBase64: await sheet([
      ["Taken Id", "emp-taken", "9876500001", "taken.id@test.example", "Professor"],
      ["Student Email", "EMP-201", "9876500002", `${studentId}@test.example`, "Professor"],
      ["Already Teacher", "EMP-202", "9876500003", `${teacherId}@test.example`, "Professor"],
    ]) }))).json();
    expect(conflicts.rows.map((row: { status: string }) => row.status)).toEqual(["EMPLOYEE_ID_CONFLICT", "ACCESS_CONFLICT", "ALREADY_REGISTERED"]);

    const email = "meera.shah@test.example";
    const fileBase64 = await sheet([["Meera Shah", "EMP-300", "+91 98765 00004", "Meera.Shah@test.example", "Associate Professor"]]);
    expect(await (await importTeachers(request("/api/v1/teacher-invites", "POST", { fileBase64 }))).json()).toMatchObject({ ready: 1 });
    const imported = await importTeachers(request("/api/v1/teacher-invites", "POST", { fileBase64, dryRun: false, rosterConfirmed: true, sendEmail: false }));
    expect(imported.status).toBe(200);
    const body = await imported.json();
    const links = new ExcelJS.Workbook();
    await links.xlsx.load(Buffer.from(body.linksWorkbook, "base64") as unknown as ArrayBuffer);
    const linkRow = links.worksheets[0].getRow(2);
    expect([1, 2, 3, 5].map((column) => linkRow.getCell(column).text)).toEqual(["Meera Shah", "EMP-300", "Associate Professor", email]);
    expect((await data.staffInvites.findOne({ normalizedEmail: email, status: "ACTIVE" }))?.staffPlacement).toMatchObject({ employeeId: "EMP-300", normalizedEmployeeId: "emp-300", phoneNumber: "+91 98765 00004" });
    // The same employee ID can't be invited twice while the first invitation is open.
    expect((await (await importTeachers(request("/api/v1/teacher-invites", "POST", { fileBase64: await sheet([["Other Person", "emp-300", "9876500005", "other@test.example", "Professor"]]) }))).json()).rows[0].status).toBe("EMPLOYEE_ID_CONFLICT");

    const meeraId = new ObjectId();
    const token = new URL(body.issued[0].inviteUrl).pathname.split("/").pop()!;
    state.user = await upsertUserFromFirebase({ uid: meeraId.toString(), email, email_verified: true, auth_time: Math.floor(Date.now() / 1000) } as DecodedIdToken, token);
    expect(state.user.role).toBe("teacher");
    expect((await completeStaff(request("/api/v1/staff-onboarding", "POST", { fullName: "Meera Shah", designation: "Associate Professor", employeeId: "EMP-300" }))).status).toBe(400);
    // Name and phone may be corrected; an attempt to change the employee ID is ignored.
    expect((await completeStaff(request("/api/v1/staff-onboarding", "POST", { fullName: "Meera R. Shah", designation: "Associate Professor", employeeId: "HACKED", phoneNumber: "+91 98765 11111" }))).status).toBe(200);
    expect((await data.memberships.findOne({ institutionId, userId: new ObjectId(state.user.id) }))?.staffProfile).toEqual({ fullName: "Meera R. Shah", designation: "Associate Professor", employeeId: "EMP-300", normalizedEmployeeId: "emp-300", phoneNumber: "+91 98765 11111" });
  });

  it("refuses an employee ID another staff member already has when a teacher completes onboarding", async () => {
    const data = collections(state.database!);
    await data.memberships.updateOne({ institutionId, userId: teacherId }, { $set: { "staffProfile.employeeId": "EMP-9", "staffProfile.normalizedEmployeeId": "emp-9" } });
    const newTeacher = new ObjectId();
    await data.memberships.insertOne({ institutionId, userId: newTeacher, role: "teacher", status: "APPROVED", createdAt: new Date(), updatedAt: new Date() });
    state.user = { ...actor(newTeacher, "teacher"), onboardingComplete: false };
    expect((await completeStaff(request("/api/v1/staff-onboarding", "POST", { fullName: "New Teacher", designation: "Professor", employeeId: "emp-9" }))).status).toBe(409);
    expect((await completeStaff(request("/api/v1/staff-onboarding", "POST", { fullName: "New Teacher", designation: "Professor", employeeId: "EMP-10" }))).status).toBe(200);
  });

  it("resends and revokes many invitations at once, skipping ones that can't take the action", async () => {
    const data = collections(state.database!);
    state.user = actor(adminId, "admin");
    const ids: string[] = [];
    for (const email of ["one@test.example", "two@test.example", "three@test.example"]) {
      const response = await issueInvite(request("/api/v1/staff-invites", "POST", { email, role: "teacher", sendEmail: false }));
      ids.push((await response.json()).invite.id);
    }
    await data.staffInvites.updateOne({ _id: new ObjectId(ids[2]) }, { $set: { status: "ACCEPTED" } });
    const before = await data.staffInvites.findOne({ _id: new ObjectId(ids[0]) });

    const resent = await bulkInvites(request("/api/v1/staff-invites/bulk", "POST", { action: "resend", ids, sendEmail: false }));
    expect(resent.status).toBe(200);
    const resentBody = await resent.json();
    expect(resentBody.done).toBe(2);
    expect(resentBody.skipped).toEqual([{ id: ids[2], email: "three@test.example", reason: "Profile reminders need email." }]);
    expect((await data.staffInvites.findOne({ _id: new ObjectId(ids[0]) }))?.tokenHash).not.toBe(before?.tokenHash);
    const links = new ExcelJS.Workbook();
    await links.xlsx.load(Buffer.from(resentBody.linksWorkbook, "base64") as unknown as ArrayBuffer);
    expect(links.worksheets[0].getColumn(1).values.slice(2)).toEqual(expect.arrayContaining(["one@test.example", "two@test.example"]));

    const revoked = await (await bulkInvites(request("/api/v1/staff-invites/bulk", "POST", { action: "revoke", ids: [...ids, new ObjectId().toString()] }))).json();
    expect(revoked.done).toBe(2);
    expect(revoked.skipped.map((item: { reason: string }) => item.reason)).toEqual(["The active invitation was not found.", "Invitation not found."]);
    expect(await data.staffInvites.countDocuments({ _id: { $in: ids.slice(0, 2).map((id) => new ObjectId(id)) }, status: "REVOKED" })).toBe(2);
    expect(await data.auditEvents.countDocuments({ action: "STAFF_INVITE_REVOKED" })).toBe(2);
    // Teachers can't use it.
    state.user = actor(teacherId, "teacher");
    expect((await bulkInvites(request("/api/v1/staff-invites/bulk", "POST", { action: "revoke", ids }))).status).toBe(403);
  });

  it("previews and advances several batches, skipping blocked ones and moving open student invitations", async () => {
    const data = collections(state.database!);
    const now = new Date();
    const finalBatch = new ObjectId();
    const busyBatch = new ObjectId();
    await data.batches.insertMany([
      { _id: finalBatch, institutionId, programId, label: "2022-2026", startYear: 2022, endYear: 2026, activeTermId: nextTermId, status: "ACTIVE", createdAt: now, updatedAt: now },
      { _id: busyBatch, institutionId, programId, label: "2025-2029", startYear: 2025, endYear: 2029, activeTermId: termId, status: "ACTIVE", createdAt: now, updatedAt: now },
    ]);
    // An open session in a batch blocks it: start one as the teacher, then file it under the second batch.
    state.user = actor(teacherId, "teacher");
    const open = await (await createSession()).json();
    await data.attendanceSessions.updateOne({ _id: new ObjectId(open.id) }, { $set: { batchId: busyBatch } });
    state.user = actor(adminId, "admin");
    const email = "waiting.student@test.example";
    const waiting = await issueInvite(request("/api/v1/staff-invites", "POST", { email, role: "student", sendEmail: false, studentPlacement: { fullName: "Waiting Student", rollNumber: "W-1", enrollmentNumber: "EN-W1", programId: programId.toString(), batchId: batchId.toString(), domainId: domainId.toString(), classId: classId.toString() } }));
    expect(waiting.status).toBe(201);
    const waitingToken = new URL((await waiting.json()).inviteUrl).pathname.split("/").pop()!;

    const ids = [batchId, finalBatch, busyBatch].map(String);
    const preview = await (await bulkAdvance(request("/api/v1/batches/advance", "POST", { batchIds: ids }))).json();
    const byId = Object.fromEntries(preview.batches.map((check: { batchId: string }) => [check.batchId, check]));
    expect(byId[String(batchId)]).toMatchObject({ blocker: null, next: { name: "Semester 2" }, students: 2, invites: 1 });
    expect(byId[String(finalBatch)].blocker).toBe("This batch is in its final semester.");
    expect(byId[String(busyBatch)].blocker).toMatch(/Attendance is open/);
    expect(preview.ready).toBe(1);
    expect(await data.batches.countDocuments({ activeTermId: nextTermId })).toBe(1); // a preview changes nothing

    const run = await (await bulkAdvance(request("/api/v1/batches/advance", "POST", { batchIds: ids, dryRun: false }))).json();
    expect(run.advanced).toBe(1);
    expect(run.results.find((result: { batchId: string }) => result.batchId === String(batchId))).toMatchObject({ status: "ADVANCED", termName: "Semester 2", students: 2, invitesMoved: 1 });
    expect(run.results.filter((result: { status: string }) => result.status === "SKIPPED")).toHaveLength(2);
    expect((await data.batches.findOne({ _id: batchId }))?.activeTermId).toEqual(nextTermId);
    expect((await data.batches.findOne({ _id: busyBatch }))?.activeTermId).toEqual(termId);
    expect((await data.staffInvites.findOne({ normalizedEmail: email, status: "ACTIVE" }))?.studentPlacement?.termId).toEqual(nextTermId);
    // The moved invitation still works: the student can accept it and complete onboarding in the new semester.
    const waitingId = new ObjectId();
    state.user = await upsertUserFromFirebase({ uid: waitingId.toString(), email, email_verified: true, auth_time: Math.floor(Date.now() / 1000) } as DecodedIdToken, waitingToken);
    expect((await completeStudent(request("/api/v1/student-onboarding", "POST", { dateOfBirth: "2005-01-01" }))).status).toBe(200);
    expect((await data.studentEnrollments.findOne({ institutionId, userId: new ObjectId(state.user.id) }))?.termId).toEqual(nextTermId);
    state.user = actor(teacherId, "teacher");
    expect((await bulkAdvance(request("/api/v1/batches/advance", "POST", { batchIds: ids }))).status).toBe(403);
  });

  it("creates a college, full initial catalog, and no-email first-admin invitation atomically", async () => {
    const now = new Date();
    const data = collections(state.database!);
    await data.platformOperators.insertOne({ userId: adminId, status: "ACTIVE", createdAt: now, updatedAt: now });
    state.user = { ...actor(adminId, "admin"), isPlatformOperator: true };
    const response = await createInternalCollege(request("/api/v1/internal/colleges", "POST", {
      name: "Northstar Institute of Technology",
      slug: "northstar-institute",
      timezone: "Asia/Kolkata",
      firstAdminEmail: "first.admin@northstar.example",
      catalog: { programs: [{
        name: "BBA",
        code: "BBA",
        durationYears: 3,
        semesters: Array.from({ length: 6 }, (_, index) => ({ number: index + 1 })),
        domains: [{ name: "Finance", code: "FIN", classes: [{ name: "FIN-1", code: "FIN-1" }] }],
        subjects: [{ name: "Business Fundamentals", code: "BF-101" }],
        batches: [{ startYear: 2026, activeSemesterNumber: 1 }],
      }] },
    }));

    expect(response.status).toBe(201);
    const result = await response.json();
    expect(result.invitation.inviteUrl).toMatch(/^https:\/\/collegebox\.test\/invite\//);
    const createdInstitutionId = new ObjectId(result.institutionId);
    const createdInstitution = await data.institutions.findOne({ _id: createdInstitutionId });
    expect(createdInstitution).toMatchObject({ name: "Northstar Institute of Technology", slug: "northstar-institute", status: "ACTIVE", registrationStatus: "APPROVED" });
    const program = await data.programs.findOne({ institutionId: createdInstitutionId, code: "BBA" });
    expect(program?.domains[0]?.classes[0]?.code).toBe("FIN-1");
    expect(await data.academicTerms.countDocuments({ institutionId: createdInstitutionId })).toBe(6);
    const batch = await data.batches.findOne({ institutionId: createdInstitutionId, programId: program?._id });
    expect(batch).toMatchObject({ startYear: 2026, endYear: 2029, label: "2026-2029" });
    expect(batch?.activeTermId).toEqual((await data.academicTerms.findOne({ institutionId: createdInstitutionId, sequenceNumber: 1 }))?._id);
    expect(await data.subjects.countDocuments({ institutionId: createdInstitutionId, programId: program?._id })).toBe(1);
    const invite = await data.staffInvites.findOne({ _id: new ObjectId(result.invitation.id), institutionId: createdInstitutionId });
    expect(invite).toMatchObject({ normalizedEmail: "first.admin@northstar.example", role: "admin", status: "ACTIVE" });
    expect(invite?.tokenHash).toHaveLength(64);
    expect(invite?.tokenHash).not.toContain(result.invitation.inviteUrl.split("/").pop());
    expect(await data.emailOutbox.countDocuments({ institutionId: createdInstitutionId })).toBe(0);
    expect(await data.auditEvents.countDocuments({ institutionId: createdInstitutionId, action: "INSTITUTION_CREATED_BY_OPERATOR" })).toBe(1);
  });

  it("does not let a college member use internal college provisioning", async () => {
    state.user = actor(teacherId, "teacher");
    const response = await createInternalCollege(request("/api/v1/internal/colleges", "POST", {}));
    expect(response.status).toBe(403);
  });

  it("lets a student regularize an absence and the session teacher approve it", async () => {
    const record = await absentRecord();
    const raised = await raise(record._id);
    expect(raised.status).toBe(201);
    const { id, attempt } = await latestRequest(record._id);
    expect(attempt).toBe(1);
    expect((await decide(id, { decision: "approve" })).status).toBe(200);
    const data = collections(state.database!);
    const updated = await data.attendanceRecords.findOne({ _id: record._id });
    expect(updated).toMatchObject({ status: "PRESENT_MANUAL", reason: "Regularized: I was in class but my phone battery died.", reviewedBy: teacherId });
    expect(updated?.regularizedAt).toBeInstanceOf(Date);
    expect((await data.regularizationRequests.findOne({ _id: new ObjectId(id) }))?.status).toBe("APPROVED");
    for (const action of ["REGULARIZATION_REQUESTED", "REGULARIZATION_APPROVED", "ATTENDANCE_RECORD_UPDATED"]) expect(await data.auditEvents.countDocuments({ institutionId, action })).toBe(1);
    expect((await decide(id, { decision: "approve" })).status).toBe(409);
    expect((await raise(record._id)).status).toBe(409);
  });

  it("allows one resubmission after a rejection and then stops", async () => {
    const record = await absentRecord();
    await raise(record._id);
    const first = await latestRequest(record._id);
    expect((await raise(record._id)).status).toBe(409);
    expect((await decide(first.id, { decision: "reject" })).status).toBe(400);
    expect((await decide(first.id, { decision: "reject", note: "You were not in the room." })).status).toBe(200);
    const second = await raise(record._id, "Please check again, I sat in the last row.");
    expect(second.status).toBe(201);
    const { id, attempt } = await latestRequest(record._id);
    expect(attempt).toBe(2);
    expect((await decide(id, { decision: "reject", note: "Still not verified." })).status).toBe(200);
    expect((await raise(record._id)).status).toBe(409);
    const data = collections(state.database!);
    expect((await data.attendanceRecords.findOne({ _id: record._id }))?.status).toBe("ABSENT");
    expect(await data.regularizationRequests.countDocuments({ institutionId, recordId: record._id })).toBe(2);
  });

  it("creates exactly one request for concurrent submissions", async () => {
    const record = await absentRecord();
    const responses = await Promise.all(Array.from({ length: 4 }, () => raise(record._id)));
    expect(responses.map((response) => response.status).sort()).toEqual([201, 409, 409, 409]);
    expect(await collections(state.database!).regularizationRequests.countDocuments({ institutionId, recordId: record._id })).toBe(1);
  });

  it("refuses other students, other teachers and other colleges", async () => {
    const record = await absentRecord();
    const otherStudent = await requestUsers.run(actor(pendingId, "student"), () => requestRegularization(request("/api/v1/regularization-requests", "POST", { recordId: record._id.toString(), reason: "This is not my record at all." })));
    expect(otherStudent.status).toBe(404);
    await raise(record._id);
    const { id } = await latestRequest(record._id);
    const otherTeacher = new ObjectId();
    await collections(state.database!).memberships.insertOne({ institutionId, userId: otherTeacher, role: "teacher", status: "APPROVED", staffProfile: { fullName: "Other", designation: "Professor", employeeId: null, phoneNumber: null }, createdAt: new Date(), updatedAt: new Date() });
    expect((await decide(id, { decision: "approve" }, actor(otherTeacher, "teacher"))).status).toBe(403);
    expect((await decide(id, { decision: "approve" }, actor(teacherId, "teacher", foreignInstitutionId))).status).toBe(404);
    expect((await decide(id, { decision: "approve" }, actor(adminId, "admin"))).status).toBe(403);
    expect((await collections(state.database!).attendanceRecords.findOne({ _id: record._id }))?.status).toBe("ABSENT");
  });

  it("closes a pending request when the teacher edits the record directly", async () => {
    const record = await absentRecord();
    await raise(record._id);
    const { id } = await latestRequest(record._id);
    const review = await requestUsers.run(actor(teacherId, "teacher"), () => reviewRecord(request(`/api/v1/attendance-records/${record._id}`, "PATCH", { status: "PRESENT_MANUAL", reason: "Confirmed in class" }), { params: Promise.resolve({ id: record._id.toString() }) }));
    expect(review.status).toBe(200);
    const data = collections(state.database!);
    expect((await data.regularizationRequests.findOne({ _id: new ObjectId(id) }))?.status).toBe("CLOSED");
    expect((await decide(id, { decision: "approve" })).status).toBe(409);
    // Marking present after the session closed counts as the teacher regularizing it.
    expect((await data.attendanceRecords.findOne({ _id: record._id }))?.regularizedBy).toBe("TEACHER");
  });

  it("refuses an approval when the record changed after the request", async () => {
    const record = await absentRecord();
    await raise(record._id);
    const { id } = await latestRequest(record._id);
    await collections(state.database!).attendanceRecords.updateOne({ _id: record._id }, { $set: { status: "PRESENT_VERIFIED", updatedAt: new Date() } });
    expect((await decide(id, { decision: "approve" })).status).toBe(409);
    expect((await collections(state.database!).regularizationRequests.findOne({ _id: new ObjectId(id) }))?.status).toBe("PENDING");
  });

  it("limits requests to the student's current semester", async () => {
    const record = await absentRecord();
    state.user = actor(adminId, "admin");
    expect((await advanceBatch(request(`/api/v1/batches/${batchId}/advance`, "POST", { termId: nextTermId.toString() }), { params: Promise.resolve({ id: batchId.toString() }) })).status).toBe(200);
    expect((await raise(record._id)).status).toBe(409);
  });

  it("records the chosen subject on the session and requires one from the same program", async () => {
    const missing = await startSession(request("/api/v1/sessions", "POST", { programId: programId.toString(), batchId: batchId.toString(), termId: termId.toString(), classId: classId.toString(), durationMinutes: 5, location: null, manualReason: "Classroom GPS unavailable" }, crypto.randomUUID()));
    expect(missing.status).toBe(400);
    expect((await missing.json()).error).toBe("Choose the subject for this session.");
    expect((await createSession(crypto.randomUUID(), { subjectId: foreignProgramSubjectId.toString() })).status).toBe(409);
    const data = collections(state.database!);
    await data.subjects.updateOne({ _id: subjectId }, { $set: { status: "INACTIVE" } });
    expect((await createSession()).status).toBe(409);
    await data.subjects.updateOne({ _id: subjectId }, { $set: { status: "ACTIVE" } });
    const created = await createSession();
    expect(created.status).toBe(201);
    const session = await data.attendanceSessions.findOne({ _id: new ObjectId((await created.json()).id) });
    expect(session).toMatchObject({ subjectId, subjectName: "Operating Systems", subjectCode: "OS-2212" });
  });

  it("filters exports by subject", async () => {
    const session = await (await createSession()).json();
    await finalizeSession({ institutionId, sessionId: new ObjectId(session.id), actorId: teacherId });
    const teacher = actor(teacherId, "teacher");
    expect(await getAttendanceExportCount(teacher, { subjectId: subjectId.toString() })).toBe(1);
    expect(await getAttendanceExportCount(teacher, { subjectId: foreignProgramSubjectId.toString() })).toBe(0);
  });

  async function closedSession(user = actor(teacherId, "teacher"), overrides: Record<string, unknown> = {}, studentLocation?: "checked-in") {
    const session = await requestUsers.run(user, async () => (await createSession(crypto.randomUUID(), overrides)).json());
    if (studentLocation) await requestUsers.run(actor(studentId, "student"), () => checkIn(request("/api/v1/check-ins", "POST", { code: session.code, location: null })));
    await finalizeSession({ institutionId, sessionId: new ObjectId(session.id), actorId: teacherId });
    return session.id as string;
  }

  async function sheetRows(response: Response, sheet: string) {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(await response.arrayBuffer());
    const rows: string[][] = [];
    workbook.getWorksheet(sheet)!.eachRow((row) => rows.push((row.values as unknown[]).slice(1).map(String)));
    return rows;
  }

  const get = (path: string) => new Request(`https://collegebox.test${path}`);

  it("gives a student only their own semester, per subject, counting review as absent", async () => {
    await closedSession();
    await closedSession(undefined, {}, "checked-in");
    const data = collections(state.database!);
    // Another student's record in a session of the same class must never appear.
    const otherStudent = new ObjectId();
    const enrollmentId = (await data.studentEnrollments.findOne({ userId: studentId }))!._id;
    const someSession = await data.attendanceSessions.findOne({ institutionId });
    await data.attendanceRecords.insertOne({ institutionId, sessionId: someSession!._id, studentId: otherStudent, enrollmentId, studentName: "Other", rollNumber: "X1", status: "PRESENT_VERIFIED", createdAt: new Date(), updatedAt: new Date() });
    const report = await getStudentSemesterReport(actor(studentId, "student"));
    expect(report?.semester).toMatchObject({ id: termId.toString(), current: true });
    expect(report?.subjects).toHaveLength(1);
    expect(report?.subjects[0]).toMatchObject({ subject: "Operating Systems", present: 0, total: 2, pendingReview: 1 });
    const response = await requestUsers.run(actor(studentId, "student"), () => studentSemesterDownload(get(`/api/v1/reports/student-semester?termId=${termId}&format=xlsx`)));
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("spreadsheetml");
    expect((await sheetRows(response, "Semester attendance"))[1]).toEqual(["Operating Systems", "OS-2212", "Lecture", "0", "2", "0.0%"]);
    expect((await requestUsers.run(actor(studentId, "student"), () => studentSemesterDownload(get(`/api/v1/reports/student-semester?termId=${termId}&format=pdf`)))).status).toBe(400);
    expect((await requestUsers.run(actor(studentId, "student"), () => studentSemesterDownload(get(`/api/v1/reports/student-semester?termId=${nextTermId}`)))).status).toBe(404);
    expect((await requestUsers.run(actor(teacherId, "teacher"), () => studentSemesterDownload(get(`/api/v1/reports/student-semester?termId=${termId}`)))).status).toBe(403);
    expect((await requestUsers.run(actor(studentId, "student"), () => studentSemesterDownload(get(`/api/v1/reports/student-semester?termId=${termId}&format=csv`)))).status).toBe(400);
  });

  it("lets any teacher in the college download every subject of a class, and audits it", async () => {
    const data = collections(state.database!);
    const otherTeacher = new ObjectId();
    const databasesId = new ObjectId();
    await data.subjects.insertOne({ _id: databasesId, institutionId, programId, code: "DB-2204", name: "Databases", status: "ACTIVE", createdAt: new Date(), updatedAt: new Date() });
    await data.memberships.insertOne({ institutionId, userId: otherTeacher, role: "teacher", status: "APPROVED", staffProfile: { fullName: "Other Teacher", designation: "Professor", employeeId: null, phoneNumber: null }, createdAt: new Date(), updatedAt: new Date() });
    await closedSession();
    await closedSession(actor(otherTeacher, "teacher"), { subjectId: databasesId.toString() }, "checked-in");
    const classParam = encodeKey({ programId: programId.toString(), batchId: batchId.toString(), termId: termId.toString(), classId: classId.toString() });
    const response = await requestUsers.run(actor(teacherId, "teacher"), () => classSemesterDownload(get(`/api/v1/reports/class-semester?class=${classParam}&format=xlsx`)));
    expect(response.status).toBe(200);
    const rows = await sheetRows(response, "Semester summary");
    expect(rows[0]).toEqual(["Roll number", "Student", "Databases (DB-2204) · Lecture", "Operating Systems (OS-2212) · Lecture", "Overall present", "Overall total", "Attendance %"]);
    expect(rows[1]).toEqual(["R0", "Student 0", "0/1", "0/1", "0", "2", "0.0%"]);
    expect(await data.auditEvents.countDocuments({ institutionId, action: "CLASS_REPORT_EXPORTED", actorId: teacherId })).toBe(1);
    expect((await requestUsers.run(actor(teacherId, "teacher", foreignInstitutionId), () => classSemesterDownload(get(`/api/v1/reports/class-semester?class=${classParam}`)))).status).toBe(403);
    expect((await requestUsers.run(actor(studentId, "student"), () => classSemesterDownload(get(`/api/v1/reports/class-semester?class=${classParam}`)))).status).toBe(403);
    // The personal register stays limited to the teacher's own sessions.
    const registerKey = { programId: programId.toString(), batchId: batchId.toString(), termId: termId.toString(), classId: classId.toString(), subjectId: databasesId.toString(), sessionType: "LECTURE" as const, labGroupId: null };
    expect((await getTeacherRegister(actor(teacherId, "teacher"), registerKey))?.rows).toHaveLength(0);
    expect((await getTeacherRegister(actor(otherTeacher, "teacher"), registerKey))?.rows[0]).toMatchObject({ cells: ["R"], totals: { present: 0, total: 1 } });
    const register = await requestUsers.run(actor(otherTeacher, "teacher"), () => registerDownload(get(`/api/v1/reports/register?class=${encodeKey(registerKey)}&format=xlsx`)));
    expect(register.status).toBe(200);
    const registerRows = await sheetRows(register, "Register");
    expect(registerRows[1].slice(0, 3)).toEqual(["R0", "Student 0", "R"]);
    expect(registerRows[1].slice(-3)).toEqual(["0", "1", "0.0%"]);
  });

  it("serves attendance exports as Excel only", async () => {
    await closedSession();
    const teacher = actor(teacherId, "teacher");
    expect((await requestUsers.run(teacher, () => exportAttendance(get("/api/v1/exports/attendance?format=csv")))).status).toBe(400);
    const excel = await requestUsers.run(teacher, () => exportAttendance(get("/api/v1/exports/attendance")));
    expect(excel.headers.get("content-type")).toContain("spreadsheetml");
    expect((await requestUsers.run(teacher, () => exportAttendance(get("/api/v1/exports/attendance?format=pdf")))).status).toBe(400);
    const classParam = encodeKey({ programId: programId.toString(), batchId: batchId.toString(), termId: termId.toString(), classId: classId.toString() });
    expect((await requestUsers.run(teacher, () => classSemesterDownload(get(`/api/v1/reports/class-semester?class=${classParam}&format=pdf`)))).status).toBe(400);
  });

  async function seedStudents(count: number) {
    const data = collections(state.database!);
    const now = new Date();
    const ids = Array.from({ length: count }, () => new ObjectId());
    await data.memberships.insertMany(ids.map((id, index) => ({ institutionId, userId: id, role: "student" as const, status: "APPROVED" as const, studentProfile: { fullName: `Lab student ${index}`, dateOfBirth: new Date("2000-01-01"), gender: null, rollNumber: `L${String(index + 1).padStart(3, "0")}`, normalizedRollNumber: `l${String(index + 1).padStart(3, "0")}`, programId, batchId, domainId, classId, termId }, createdAt: now, updatedAt: now })));
    await data.studentEnrollments.insertMany(ids.map((id) => ({ institutionId, userId: id, programId, batchId, domainId, classId, termId, status: "APPROVED" as const, createdAt: now, updatedAt: now })));
    return ids;
  }

  const labGroups = (body: Record<string, unknown>) => requestUsers.run(actor(adminId, "admin"), () => manageLabGroups(request("/api/v1/lab-groups", "POST", { programId: programId.toString(), batchId: batchId.toString(), classId: classId.toString(), ...body })));

  async function groupIds() {
    const program = await collections(state.database!).programs.findOne({ _id: programId });
    return program!.domains[0].classes[0].labGroups!.map((group) => group._id);
  }

  it("splits a class into lab groups and rosters only the chosen group for a lab", async () => {
    await seedStudents(59); // 60 approved students with the existing one
    expect((await labGroups({ action: "autoSplit" })).status).toBe(409); // no groups yet
    expect((await labGroups({ action: "saveGroups", groups: [{ name: "G1", code: "G1" }, { name: "G2", code: "G2" }, { name: "G3", code: "G3" }] })).status).toBe(200);
    expect((await labGroups({ action: "autoSplit" })).status).toBe(200);
    const [g1, g2, g3] = await groupIds();
    const data = collections(state.database!);
    for (const group of [g1, g2, g3]) expect(await data.studentEnrollments.countDocuments({ institutionId, termId, classId, labGroupId: group })).toBe(20);
    expect((await data.memberships.findOne({ institutionId, userId: studentId }))?.studentProfile?.labGroupId).toBeDefined();

    const g1Lab = await (await createSession(crypto.randomUUID(), { sessionType: "LAB", labGroupId: g1.toString() })).json();
    expect(await data.attendanceRecords.countDocuments({ institutionId, sessionId: new ObjectId(g1Lab.id) })).toBe(20);
    expect(await data.attendanceSessions.findOne({ _id: new ObjectId(g1Lab.id) })).toMatchObject({ sessionType: "LAB", labGroupName: "G1" });
    // A second teacher can run G2's lab at the same time.
    const otherTeacher = new ObjectId();
    await data.memberships.insertOne({ institutionId, userId: otherTeacher, role: "teacher", status: "APPROVED", staffProfile: { fullName: "Lab Teacher", designation: "Assistant", employeeId: null, phoneNumber: null }, createdAt: new Date(), updatedAt: new Date() });
    const g2Lab = await requestUsers.run(actor(otherTeacher, "teacher"), () => createSession(crypto.randomUUID(), { sessionType: "LAB", labGroupId: g2.toString() }));
    expect(g2Lab.status).toBe(201);
    // A teacher runs one session at a time, and a class can't take a lecture while any of its labs is open.
    const busyTeacher = await createSession(crypto.randomUUID(), { sessionType: "LAB", labGroupId: g3.toString() });
    expect(busyTeacher.status).toBe(409);
    expect(await busyTeacher.json()).toMatchObject({ reason: "TEACHER_BUSY", openSessionId: g1Lab.id });
    await finalizeSession({ institutionId, sessionId: new ObjectId(g1Lab.id), actorId: teacherId });
    const busyClass = await createSession();
    expect(busyClass.status).toBe(409);
    const busyBody = await busyClass.json();
    expect(busyBody.reason).toBe("CLASS_BUSY");
    expect(busyBody.error).toMatch(/^Test User already has attendance open for .+ \(Lab · G2\) until/);
    expect(busyBody.openSessionId).toBeUndefined();
    await finalizeSession({ institutionId, sessionId: new ObjectId((await g2Lab.json()).id), actorId: otherTeacher });
    // A lecture still includes the whole class; a group from another class is refused.
    const lecture = await (await createSession()).json();
    expect(await data.attendanceRecords.countDocuments({ institutionId, sessionId: new ObjectId(lecture.id) })).toBe(60);
    await finalizeSession({ institutionId, sessionId: new ObjectId(lecture.id), actorId: teacherId });
    expect((await createSession(crypto.randomUUID(), { sessionType: "LAB", labGroupId: new ObjectId().toString() })).status).toBe(409);
    expect((await createSession(crypto.randomUUID(), { sessionType: "LECTURE", labGroupId: g1.toString() })).status).toBe(400);
    expect((await createSession(crypto.randomUUID(), { sessionType: undefined })).status).toBe(400);
  });

  it("counts each student's labs against their own group only, with no division", async () => {
    await seedStudents(5);
    await labGroups({ action: "saveGroups", groups: [{ name: "G1", code: "G1" }, { name: "G3", code: "G3" }] });
    await labGroups({ action: "autoSplit" }); // 6 students → 3 + 3
    const [g1, g3] = await groupIds();
    for (const group of [g1, g1, g3]) {
      const lab = await (await createSession(crypto.randomUUID(), { sessionType: "LAB", labGroupId: group.toString() })).json();
      await finalizeSession({ institutionId, sessionId: new ObjectId(lab.id), actorId: teacherId });
    }
    const report = await getClassSemesterReport(actor(teacherId, "teacher"), { programId: programId.toString(), batchId: batchId.toString(), termId: termId.toString(), classId: classId.toString() });
    const lab = report!.subjects.find((subject) => subject.sessionType === "LAB")!;
    expect(lab.heldByGroup).toEqual({ G1: 2, G3: 1 });
    const data = collections(state.database!);
    const g1Student = (await data.studentEnrollments.findOne({ institutionId, labGroupId: g1 }))!.userId.toString();
    const g3Student = (await data.studentEnrollments.findOne({ institutionId, labGroupId: g3 }))!.userId.toString();
    const labIndex = report!.subjects.indexOf(lab);
    expect(report!.rows.find((row) => row.student.id === g1Student)!.subjects[labIndex].total).toBe(2);
    expect(report!.rows.find((row) => row.student.id === g3Student)!.subjects[labIndex].total).toBe(1);
  });

  it("refuses to remove a lab group in use and carries groups into the next semester", async () => {
    await labGroups({ action: "saveGroups", groups: [{ name: "G1", code: "G1" }] });
    const [g1] = await groupIds();
    expect((await labGroups({ action: "assign", assignments: [{ userId: studentId.toString(), labGroupId: g1.toString() }] })).status).toBe(200);
    expect((await labGroups({ action: "saveGroups", groups: [] })).status).toBe(409);
    expect((await labGroups({ action: "assign", assignments: [{ userId: new ObjectId().toString(), labGroupId: g1.toString() }] })).status).toBe(409);
    state.user = actor(adminId, "admin");
    expect((await advanceBatch(request(`/api/v1/batches/${batchId}/advance`, "POST", { termId: nextTermId.toString() }), { params: Promise.resolve({ id: batchId.toString() }) })).status).toBe(200);
    expect((await collections(state.database!).studentEnrollments.findOne({ institutionId, userId: studentId, termId: nextTermId }))?.labGroupId).toEqual(g1);
  });

  it("lets a teacher mark students present for their own sessions all semester, not after it", async () => {
    const record = await absentRecord();
    const data = collections(state.database!);
    // Make the session 12 days old: beyond the old 7-day limit, still the current semester.
    const twelveDaysAgo = new Date(Date.now() - 12 * 24 * 60 * 60_000);
    await data.attendanceSessions.updateOne({ _id: record.sessionId }, { $set: { openedAt: twelveDaysAgo, closesAt: twelveDaysAgo, closedAt: twelveDaysAgo } });
    await raise(record._id);
    const { id: requestId } = await latestRequest(record._id);
    const mark = (user: ReturnType<typeof actor>, recordIds: string[]) => requestUsers.run(user, () => teacherRegularize(request("/api/v1/attendance-records/regularize", "POST", { recordIds, reason: "present, phone failed" })));
    const otherTeacher = new ObjectId();
    await data.memberships.insertOne({ institutionId, userId: otherTeacher, role: "teacher", status: "APPROVED", staffProfile: { fullName: "Other", designation: "Professor", employeeId: null, phoneNumber: null }, createdAt: new Date(), updatedAt: new Date() });
    expect((await mark(actor(otherTeacher, "teacher"), [record._id.toString()])).status).toBe(403);
    expect((await mark(actor(teacherId, "teacher"), [record._id.toString()])).status).toBe(200);
    expect(await data.attendanceRecords.findOne({ _id: record._id })).toMatchObject({ status: "PRESENT_MANUAL", regularizedBy: "TEACHER", reason: "Regularized by teacher: present, phone failed" });
    expect((await data.regularizationRequests.findOne({ _id: new ObjectId(requestId) }))?.status).toBe("CLOSED");
    expect(await data.auditEvents.countDocuments({ institutionId, action: "ATTENDANCE_REGULARIZED_BY_TEACHER" })).toBe(1);
    // Already present now, so a repeat is refused rather than silently rewritten.
    expect((await mark(actor(teacherId, "teacher"), [record._id.toString()])).status).toBe(409);
    // The single-record review also works beyond 7 days within the semester.
    const second = await absentRecord();
    await data.attendanceSessions.updateOne({ _id: second.sessionId }, { $set: { closedAt: twelveDaysAgo } });
    expect((await requestUsers.run(actor(teacherId, "teacher"), () => reviewRecord(request(`/api/v1/attendance-records/${second._id}`, "PATCH", { status: "PRESENT_MANUAL", reason: "Confirmed later" }), { params: Promise.resolve({ id: second._id.toString() }) }))).status).toBe(200);
    expect((await data.attendanceRecords.findOne({ _id: second._id }))?.regularizedBy).toBe("TEACHER");
    // Once the batch moves to the next semester, the old sessions are locked for teachers.
    const third = await absentRecord();
    state.user = actor(adminId, "admin");
    expect((await advanceBatch(request(`/api/v1/batches/${batchId}/advance`, "POST", { termId: nextTermId.toString() }), { params: Promise.resolve({ id: batchId.toString() }) })).status).toBe(200);
    expect((await mark(actor(teacherId, "teacher"), [third._id.toString()])).status).toBe(403);
  });

  it("takes one subject-wise request for several absences and lets the teacher decide each", async () => {
    const records = [await absentRecord(), await absentRecord(), await absentRecord()];
    const ids = records.map((record) => record._id.toString());
    const student = actor(studentId, "student");
    // The dashboard offers all three absences of the subject for regularization.
    const report = await getStudentSemesterReport(student);
    expect(report?.subjects[0].requestable.map((absence) => absence.recordId).sort()).toEqual([...ids].sort());
    const raised = await requestUsers.run(student, () => requestRegularization(request("/api/v1/regularization-requests", "POST", { recordIds: ids, reason: "I attended all three classes but my GPS failed." })));
    expect(raised.status).toBe(201);
    expect((await raised.json()).requested).toBe(3);
    const data = collections(state.database!);
    const created = await data.regularizationRequests.find({ institutionId, recordId: { $in: records.map((record) => record._id) } }).toArray();
    expect(new Set(created.map((request) => request.groupId?.toString())).size).toBe(1);
    expect(created.every((request) => request.subjectId?.equals(subjectId) && request.sessionType === "LECTURE")).toBe(true);
    const byRecord = (recordId: ObjectId) => created.find((request) => request.recordId.equals(recordId))!._id.toString();
    const decide = (user: ReturnType<typeof actor>, body: unknown) => requestUsers.run(user, () => decideMany(request("/api/v1/regularization-requests/decide", "POST", body)));
    expect((await decide(actor(teacherId, "teacher"), { reject: [byRecord(records[2]._id)] })).status).toBe(400); // rejection needs a note
    const otherTeacher = new ObjectId();
    await data.memberships.insertOne({ institutionId, userId: otherTeacher, role: "teacher", status: "APPROVED", staffProfile: { fullName: "Other", designation: "Professor", employeeId: null, phoneNumber: null }, createdAt: new Date(), updatedAt: new Date() });
    expect((await decide(actor(otherTeacher, "teacher"), { approve: [byRecord(records[0]._id)] })).status).toBe(403);
    expect((await decide(actor(teacherId, "teacher"), { approve: [byRecord(records[0]._id), byRecord(records[1]._id)], reject: [byRecord(records[2]._id)], note: "Not seen in the third class." })).status).toBe(200);
    const after = await data.attendanceRecords.find({ _id: { $in: records.map((record) => record._id) } }).toArray();
    expect(after.filter((record) => record.status === "PRESENT_MANUAL" && record.regularizedBy === "STUDENT_REQUEST")).toHaveLength(2);
    expect(after.find((record) => record._id.equals(records[2]._id))?.status).toBe("ABSENT");
    expect(await data.auditEvents.countDocuments({ institutionId, action: "REGULARIZATION_APPROVED" })).toBe(2);
    expect(await data.auditEvents.countDocuments({ institutionId, action: "REGULARIZATION_REJECTED" })).toBe(1);
    // The rejected class can be requested once more.
    const updated = await getStudentSemesterReport(student);
    expect(updated?.subjects[0].requestable).toEqual([expect.objectContaining({ recordId: records[2]._id.toString(), retry: true })]);
  });

  it("splits a mixed selection into one request per subject and type, and lists the semester's classes by date", async () => {
    const data = collections(state.database!);
    const otherSubject = new ObjectId();
    await data.subjects.insertOne({ _id: otherSubject, institutionId, programId, code: "CN-3301", name: "Computer Networks", status: "ACTIVE", createdAt: new Date(), updatedAt: new Date() });
    await absentRecord();
    const cn = await (await createSession(crypto.randomUUID(), { subjectId: otherSubject.toString() })).json();
    await finalizeSession({ institutionId, sessionId: new ObjectId(cn.id), actorId: teacherId });
    const lab = await (await createSession(crypto.randomUUID(), { sessionType: "LAB" })).json();
    await finalizeSession({ institutionId, sessionId: new ObjectId(lab.id), actorId: teacherId });
    const absences = await data.attendanceRecords.find({ institutionId, studentId, status: "ABSENT" }).toArray();
    expect(absences).toHaveLength(3);

    const student = actor(studentId, "student");
    const before = await getStudentSemesterClasses(student);
    expect(before?.classes).toHaveLength(3);
    expect(before?.classes.every((item) => item.status === "ABSENT" && item.requestable && /^\d{4}-\d{2}-\d{2}$/.test(item.date))).toBe(true);
    expect(before?.firstDate).toBe(before?.lastDate);
    expect(new Set(before?.classes.map((item) => `${item.subject}|${item.sessionType}`)).size).toBe(3);

    const response = await requestUsers.run(student, () => requestRegularization(request("/api/v1/regularization-requests", "POST", { recordIds: absences.map((record) => record._id.toString()), reason: "I attended all of these classes that day.", splitBySubject: true })));
    expect(response.status).toBe(201);
    const body = await response.json();
    expect(body.requested).toBe(3);
    expect(body.groups).toHaveLength(3);
    const requests = await data.regularizationRequests.find({ institutionId, studentId }).toArray();
    expect(new Set(requests.map((item) => String(item.groupId))).size).toBe(3);
    expect(new Set(requests.map((item) => `${item.subjectId}:${item.sessionType}`)).size).toBe(3);

    const after = await getStudentSemesterClasses(student);
    expect(after?.classes.every((item) => item.status === "REQUEST_PENDING" && !item.requestable)).toBe(true);
  });

  it("filters teacher sessions and student classes by date in the college's timezone", async () => {
    const data = collections(state.database!);
    const ids: ObjectId[] = [];
    for (let index = 0; index < 3; index += 1) ids.push((await absentRecord()).sessionId);
    // 14 Oct 23:30 IST is still 14 Oct locally though it is 18:00 UTC; 13 Oct and 20 Oct fall outside 14–15 Oct.
    const openedAt = [new Date("2026-10-13T10:00:00Z"), new Date("2026-10-14T18:00:00Z"), new Date("2026-10-20T05:00:00Z")];
    for (const [index, id] of ids.entries()) await data.attendanceSessions.updateOne({ _id: id }, { $set: { openedAt: openedAt[index] } });
    const range = { from: "2026-10-14", to: "2026-10-15" };

    const teacher = actor(teacherId, "teacher");
    expect((await getTeacherSessionList(teacher)).total).toBe(3);
    const filtered = await getTeacherSessionList(teacher, 1, range);
    expect(filtered.total).toBe(1);
    expect(filtered.sessions.map((session) => session._id.toString())).toEqual([ids[1].toString()]);
    expect((await getTeacherSessionList(teacher, 1, { from: "2026-10-20", to: null })).total).toBe(1);

    const student = actor(studentId, "student");
    const all = await getStudentAttendance(student);
    const day = await getStudentAttendance(student, 1, range);
    expect(all.rowTotal).toBe(3);
    expect(day.rowTotal).toBe(1);
    expect(day.rows).toHaveLength(1);
    // The filter narrows the list only; attendance totals still cover every class.
    expect(day.total).toBe(all.total);
  });

  it("filters a student's classes by subject, alone or with dates", async () => {
    const data = collections(state.database!);
    const otherSubject = new ObjectId();
    await data.subjects.insertOne({ _id: otherSubject, institutionId, programId, code: "CN-3301", name: "Computer Networks", status: "ACTIVE", createdAt: new Date(), updatedAt: new Date() });
    const os = [await absentRecord(), await absentRecord()];
    const session = await (await createSession(crypto.randomUUID(), { subjectId: otherSubject.toString() })).json();
    await finalizeSession({ institutionId, sessionId: new ObjectId(session.id), actorId: teacherId });
    await data.attendanceSessions.updateOne({ _id: os[0].sessionId }, { $set: { openedAt: new Date("2026-10-13T05:00:00Z") } });
    await data.attendanceSessions.updateOne({ _id: os[1].sessionId }, { $set: { openedAt: new Date("2026-10-20T05:00:00Z") } });

    const student = actor(studentId, "student");
    const all = await getStudentAttendance(student);
    expect(all.subjects.map((subject) => subject.name)).toEqual(["Computer Networks", "Operating Systems"]);
    const osId = all.subjects.find((subject) => subject.name === "Operating Systems")!.id;

    const cn = await getStudentAttendance(student, 1, undefined, otherSubject.toString());
    expect(cn.rowTotal).toBe(1);
    expect(cn.rows[0].subjectName).toBe("Computer Networks");
    const osWeek = await getStudentAttendance(student, 1, { from: "2026-10-19", to: "2026-10-25" }, osId);
    expect(osWeek.rows.map((row) => row.id)).toEqual([os[1]._id.toString()]);
    // Totals stay whole, and a malformed subject is ignored rather than failing the page.
    expect(cn.total).toBe(all.total);
    expect((await getStudentAttendance(student, 1, undefined, "not-an-id")).rowTotal).toBe(all.rowTotal);
  });

  it("runs manual attendance without check-ins: the teacher marks everyone present or absent", async () => {
    const data = collections(state.database!);
    const [second] = await seedStudents(1);
    const session = await (await createSession(crypto.randomUUID(), { manual: true })).json();
    const sessionId = new ObjectId(session.id);
    const student = actor(studentId, "student");

    // Students can't check in, by code or from the Class is live card, which says the teacher is marking.
    for (const body of [{ code: session.code, location: null }, { sessionId: session.id, location: null }]) {
      const response = await requestUsers.run(student, () => checkIn(request("/api/v1/check-ins", "POST", body)));
      expect(response.status).toBeGreaterThanOrEqual(400);
      expect((await response.json()).error).toMatch(/marking attendance/);
    }
    expect((await (await requestUsers.run(student, () => liveClasses(get("/api/v1/check-ins/live")))).json()).classes[0]).toMatchObject({ id: session.id, manual: true });
    expect(sessionOpenedNotice({ id: "s1", subjectName: "Databases", className: "CSE-1", manual: true, minutes: 5 })).toEqual({ title: "Databases · Lecture: attendance started", body: "Your teacher is marking attendance in class. You don't need to check in.", url: "/student", tag: "session-s1" });
    const remind = await requestUsers.run(actor(teacherId, "teacher"), () => updateSession(request(`/api/v1/sessions/${session.id}`, "PATCH", { action: "remind" }), { params: Promise.resolve({ id: session.id }) }));
    expect(remind.status).toBe(409);

    const records = await data.attendanceRecords.find({ sessionId }).toArray();
    const mine = records.find((record) => record.studentId.equals(studentId))!;
    const theirs = records.find((record) => record.studentId.equals(second))!;
    const mark = (recordIds: string[], status: string) => requestUsers.run(actor(teacherId, "teacher"), () => markPresentInSession(request(`/api/v1/sessions/${session.id}/mark-present`, "POST", { recordIds, status }), { params: Promise.resolve({ id: session.id }) }));
    // Everyone present, then one changed to absent.
    expect(await (await mark(records.map((record) => record._id.toString()), "PRESENT_MANUAL")).json()).toEqual({ marked: records.length });
    expect(await (await mark([theirs._id.toString()], "ABSENT")).json()).toEqual({ marked: 1 });
    expect((await data.attendanceRecords.findOne({ _id: mine._id }))?.status).toBe("PRESENT_MANUAL");
    expect(await data.attendanceRecords.findOne({ _id: theirs._id })).toMatchObject({ status: "ABSENT", reason: "Marked absent by teacher in class." });
    expect(await data.auditEvents.findOne({ resourceId: theirs._id, "after.status": "ABSENT" })).toBeTruthy();

    // Once closed, absent only decides a check-in still waiting for review: a marked-present student stays present.
    await finalizeSession({ institutionId, sessionId, actorId: teacherId });
    expect(await (await mark([mine._id.toString()], "ABSENT")).json()).toEqual({ marked: 0 });
    expect((await data.attendanceRecords.findOne({ _id: mine._id }))?.status).toBe("PRESENT_MANUAL");
  });

  it("filters History by status and semester to match the home tiles", async () => {
    const data = collections(state.database!);
    const [present, review, absent] = [await absentRecord(), await absentRecord(), await absentRecord()];
    await data.attendanceRecords.updateOne({ _id: present._id }, { $set: { status: "PRESENT_VERIFIED" } });
    await data.attendanceRecords.updateOne({ _id: review._id }, { $set: { status: "PRESENT_UNVERIFIED" } });
    // A class still open (not yet held) is listed under All but not counted, like the tiles.
    await createSession();
    const student = actor(studentId, "student");
    const report = (await getStudentSemesterReport(student))!;

    const semester = await getStudentAttendance(student, 1, undefined, null, { termId: termId.toString() });
    expect(semester.statusCounts).toEqual({ all: report.overall.total, present: report.overall.present, absent: 1, review: report.overall.pendingReview });
    expect(semester.rowTotal).toBe(report.overall.total);
    const onlyPresent = await getStudentAttendance(student, 1, undefined, null, { status: "present", termId: termId.toString() });
    expect(onlyPresent.rows.map((row) => row.id)).toEqual([present._id.toString()]);
    expect((await getStudentAttendance(student, 1, undefined, null, { status: "review" })).rows.map((row) => row.id)).toEqual([review._id.toString()]);
    expect((await getStudentAttendance(student, 1, undefined, null, { status: "absent" })).rows.map((row) => row.id)).toEqual([absent._id.toString()]);
    // Without a semester the open class is listed too; another semester has nothing.
    expect((await getStudentAttendance(student)).rowTotal).toBe(4);
    expect((await getStudentAttendance(student, 1, undefined, null, { termId: new ObjectId().toString() })).rowTotal).toBe(0);
  });

  it("finds the teacher's running session so they can get back to it", async () => {
    const teacher = actor(teacherId, "teacher");
    expect(await requestUsers.run(teacher, () => getTeacherOpenSession(teacher))).toBeNull();
    const session = await (await createSession(crypto.randomUUID(), { manual: true })).json();
    expect(await getTeacherOpenSession(teacher)).toMatchObject({ id: session.id, subject: "Operating Systems", sessionType: "LECTURE", manual: true });
    // Students and other teachers don't see it; once closed or past its time it's gone.
    expect(await getTeacherOpenSession(actor(studentId, "student"))).toBeNull();
    expect(await getTeacherOpenSession(actor(new ObjectId(), "teacher"))).toBeNull();
    await collections(state.database!).attendanceSessions.updateOne({ _id: new ObjectId(session.id) }, { $set: { closesAt: new Date(Date.now() - 1000) } });
    expect(await getTeacherOpenSession(teacher)).toBeNull();
  });

  it("refuses mixed-subject requests and is all-or-nothing", async () => {
    const data = collections(state.database!);
    const otherSubject = new ObjectId();
    await data.subjects.insertOne({ _id: otherSubject, institutionId, programId, code: "CN-3301", name: "Computer Networks", status: "ACTIVE", createdAt: new Date(), updatedAt: new Date() });
    const osAbsence = await absentRecord();
    const session = await (await createSession(crypto.randomUUID(), { subjectId: otherSubject.toString() })).json();
    await finalizeSession({ institutionId, sessionId: new ObjectId(session.id), actorId: teacherId });
    const cnAbsence = (await data.attendanceRecords.findOne({ institutionId, sessionId: new ObjectId(session.id), studentId }))!;
    const send = (recordIds: string[]) => requestUsers.run(actor(studentId, "student"), () => requestRegularization(request("/api/v1/regularization-requests", "POST", { recordIds, reason: "I attended these classes in person." })));
    expect((await send([osAbsence._id.toString(), cnAbsence._id.toString()])).status).toBe(409);
    // A lab of the same subject is a separate request from its lectures.
    const lab = await (await createSession(crypto.randomUUID(), { sessionType: "LAB" })).json();
    await finalizeSession({ institutionId, sessionId: new ObjectId(lab.id), actorId: teacherId });
    const labAbsence = (await data.attendanceRecords.findOne({ institutionId, sessionId: new ObjectId(lab.id), studentId }))!;
    expect((await send([osAbsence._id.toString(), labAbsence._id.toString()])).status).toBe(409);
    // One already-pending record blocks the whole request; nothing is created.
    const secondOs = await absentRecord();
    expect((await send([osAbsence._id.toString()])).status).toBe(201);
    const blocked = await send([osAbsence._id.toString(), secondOs._id.toString()]);
    expect(blocked.status).toBe(409);
    expect((await blocked.json()).failures).toHaveLength(1);
    expect(await data.regularizationRequests.countDocuments({ institutionId, recordId: secondOs._id })).toBe(0);
  });

  it("flags a second student checking in from the same phone in a session", async () => {
    const [friend, other] = await seedStudents(2);
    const session = await (await createSession()).json();
    const checkInWith = (id: ObjectId, cookie?: string) => {
      const base = request("/api/v1/check-ins", "POST", { code: session.code, location: null });
      const headers = new Headers(base.headers);
      if (cookie) headers.set("cookie", cookie);
      return requestUsers.run(actor(id, "student"), () => checkIn(new Request(base, { headers })));
    };
    const first = await checkInWith(studentId);
    expect(first.status).toBe(201);
    const setCookie = first.headers.get("set-cookie") ?? "";
    expect(setCookie).toMatch(/^cb_device=[A-Za-z0-9_-]{43};/);
    expect(setCookie.toLowerCase()).toContain("httponly");
    const cookie = setCookie.split(";")[0];
    const shared = await checkInWith(friend, cookie);
    expect((await shared.json())).toMatchObject({ status: "PRESENT_UNVERIFIED", reason: "SHARED_DEVICE" });
    expect(shared.headers.get("set-cookie")).toBeNull();
    expect((await (await checkInWith(other)).json()).reason).not.toBe("SHARED_DEVICE");
    const data = collections(state.database!);
    expect((await data.attendanceRecords.findOne({ institutionId, studentId }))?.reason).toBe("TEACHER_LOCATION_UNAVAILABLE");
    const stored = await data.attendanceRecords.findOne({ institutionId, studentId: friend });
    expect(stored?.deviceHash).toMatch(/^[0-9a-f]{64}$/);
    expect(stored?.deviceHash).not.toContain(cookie.split("=")[1]);
    // The roster names who shared the phone, without exposing the hash.
    const roster = await requestUsers.run(actor(teacherId, "teacher"), async () => (await readSession(new Request(`https://collegebox.test/api/v1/sessions/${session.id}`), { params: Promise.resolve({ id: session.id }) })).json());
    const friendRow = roster.roster.find((row: { rollNumber: string }) => row.rollNumber === "L001");
    expect(friendRow.sharedWith).toEqual(["R0"]);
    expect(JSON.stringify(roster)).not.toContain(stored!.deviceHash!);
  });

  it("marks students present in bulk from the live roster, with the teacher's rules", async () => {
    const data = collections(state.database!);
    const mark = (sessionId: string, recordIds: string[], user = actor(teacherId, "teacher")) => requestUsers.run(user, () => markPresentInSession(request(`/api/v1/sessions/${sessionId}/mark-present`, "POST", { recordIds }), { params: Promise.resolve({ id: sessionId }) }));
    const open = await (await createSession()).json();
    const waiting = (await data.attendanceRecords.findOne({ institutionId, sessionId: new ObjectId(open.id), studentId }))!;
    expect((await mark(open.id, [waiting._id.toString()], actor(new ObjectId(), "teacher"))).status).toBe(403);
    expect(await (await mark(open.id, [waiting._id.toString()])).json()).toEqual({ marked: 1 });
    const live = await data.attendanceRecords.findOne({ _id: waiting._id });
    expect(live).toMatchObject({ status: "PRESENT_MANUAL", reason: "Confirmed by teacher in class." });
    expect(live?.regularizedAt).toBeUndefined();
    // Already present: nothing changes the second time.
    expect(await (await mark(open.id, [waiting._id.toString()])).json()).toEqual({ marked: 0 });

    // After closing, marking present is a teacher regularization and closes the student's open request.
    await finalizeSession({ institutionId, sessionId: new ObjectId(open.id), actorId: teacherId });
    const absence = await absentRecord();
    expect((await raise(absence._id)).status).toBe(201);
    expect(await (await mark(absence.sessionId.toString(), [absence._id.toString()])).json()).toEqual({ marked: 1 });
    expect(await data.attendanceRecords.findOne({ _id: absence._id })).toMatchObject({ status: "PRESENT_MANUAL", regularizedBy: "TEACHER" });
    expect(await data.regularizationRequests.findOne({ recordId: absence._id })).toMatchObject({ status: "CLOSED" });
    expect(await data.auditEvents.countDocuments({ institutionId, action: "ATTENDANCE_RECORD_UPDATED" })).toBe(2);
  });

  it("lets an administrator set the attendance minimum students are warned against", async () => {
    const data = collections(state.database!);
    const update = (body: unknown, user: AppUser) => requestUsers.run(user, () => updateCollegeSettings(request("/api/v1/institution-settings", "PATCH", body)));
    expect((await update({ minimumAttendancePercent: 80 }, actor(teacherId, "teacher"))).status).toBe(403);
    expect((await update({ minimumAttendancePercent: 0 }, actor(adminId, "admin"))).status).toBe(400);
    expect((await update({ minimumAttendancePercent: 80.5 }, actor(adminId, "admin"))).status).toBe(400);
    expect((await getStudentSemesterReport(actor(studentId, "student")))?.college.minimumPercent ?? 75).toBe(75);
    expect((await update({ minimumAttendancePercent: 80 }, actor(adminId, "admin"))).status).toBe(200);
    expect((await data.institutions.findOne({ _id: institutionId }))?.minimumAttendancePercent).toBe(80);
    expect(await data.auditEvents.findOne({ institutionId, action: "ATTENDANCE_MINIMUM_UPDATED" })).toMatchObject({ before: { minimumAttendancePercent: 75 }, after: { minimumAttendancePercent: 80 } });
    await absentRecord();
    expect((await getStudentSemesterReport(actor(studentId, "student")))?.college.minimumPercent).toBe(80);
  });

  it("offers a teacher's recent class, subject and type combinations, newest first", async () => {
    const data = collections(state.database!);
    const lecture = await absentRecord();
    const lab = await (await createSession(crypto.randomUUID(), { sessionType: "LAB" })).json();
    await finalizeSession({ institutionId, sessionId: new ObjectId(lab.id), actorId: teacherId });
    await absentRecord();
    await data.attendanceSessions.updateOne({ _id: lecture.sessionId }, { $set: { openedAt: new Date("2026-01-01T05:00:00Z") } });
    const recent = await getTeacherRecentClasses(actor(teacherId, "teacher"));
    expect(recent.map((choice) => choice.sessionType)).toEqual(["LECTURE", "LAB"]);
    expect(recent[0]).toMatchObject({ programId: programId.toString(), batchId: batchId.toString(), classId: classId.toString(), subjectId: subjectId.toString(), labGroupId: null });
    expect(await getTeacherRecentClasses(actor(new ObjectId(), "teacher"))).toEqual([]);
  });

  it("shows a student's classes by day in the college's timezone", async () => {
    const data = collections(state.database!);
    const absence = await absentRecord();
    await data.attendanceSessions.updateOne({ _id: absence.sessionId }, { $set: { openedAt: new Date("2026-10-14T18:00:00Z") } });
    const student = actor(studentId, "student");
    // 23:30 IST on 14 Oct still counts as 14 Oct in the college's timezone.
    const october = await getStudentMonth(student, "2026-10", null);
    expect(Object.keys(october)).toEqual(["2026-10-14"]);
    expect(october["2026-10-14"][0]).toMatchObject({ status: "ABSENT", subject: "Operating Systems", sessionType: "LECTURE" });
    expect(await getStudentMonth(student, "2026-09", null)).toEqual({});
    expect(await getStudentMonth(student, "2026-10", new ObjectId().toString())).toEqual({});
  });

  it("checks students in from the Class is live card unless the teacher requires the code", async () => {
    const student = actor(studentId, "student");
    const session = await (await createSession()).json();
    const live = async () => (await (await requestUsers.run(student, () => liveClasses(get("/api/v1/check-ins/live")))).json()).classes;
    expect((await live()).map((item: { id: string }) => item.id)).toEqual([session.id]);
    expect(await requestUsers.run(actor(teacherId, "teacher"), async () => (await liveClasses(get("/api/v1/check-ins/live"))).json())).toEqual({ classes: [] });

    // The teacher switches the code on: the card's session-only check-in is refused, the code still works.
    const toggle = (value: boolean) => requestUsers.run(actor(teacherId, "teacher"), () => updateSession(request(`/api/v1/sessions/${session.id}`, "PATCH", { action: "requireCode", value }), { params: Promise.resolve({ id: session.id }) }));
    expect((await toggle(true)).status).toBe(200);
    expect((await live())[0].requireCode).toBe(true);
    const refused = await requestUsers.run(student, () => checkIn(request("/api/v1/check-ins", "POST", { sessionId: session.id, location: null })));
    expect(refused.status).toBe(403);
    expect((await refused.json()).code).toBe("CODE_REQUIRED");
    expect((await toggle(false)).status).toBe(200);

    const accepted = await requestUsers.run(student, () => checkIn(request("/api/v1/check-ins", "POST", { sessionId: session.id, location: null })));
    expect(accepted.status).toBe(201);
    // No location means teacher review; the standing counts this class (awaiting review counts absent until approved).
    expect(await accepted.json()).toMatchObject({ status: "PRESENT_UNVERIFIED", standing: { subject: "Operating Systems", sessionType: "LECTURE", present: 0, total: 1, minimumPercent: 75 } });
    expect(await live()).toEqual([]);
    expect((await requestUsers.run(student, () => checkIn(request("/api/v1/check-ins", "POST", { code: session.code, sessionId: session.id, location: null })))).status).toBe(400);
    expect(await collections(state.database!).auditEvents.countDocuments({ institutionId, action: "SESSION_CODE_REQUIREMENT_CHANGED" })).toBe(2);
  });

  it("lists students below the minimum and downloads the shortage list", async () => {
    const data = collections(state.database!);
    const classParam = encodeKey({ programId: programId.toString(), batchId: batchId.toString(), termId: termId.toString(), classId: classId.toString() });
    const download = (user: AppUser) => requestUsers.run(user, () => lowAttendanceDownload(get(`/api/v1/reports/low-attendance?class=${classParam}&format=xlsx`)));
    const present = await (await createSession()).json();
    await requestUsers.run(actor(studentId, "student"), () => checkIn(request("/api/v1/check-ins", "POST", { code: present.code, location: null })));
    await data.attendanceRecords.updateOne({ sessionId: new ObjectId(present.id), studentId }, { $set: { status: "PRESENT_MANUAL" } });
    await finalizeSession({ institutionId, sessionId: new ObjectId(present.id), actorId: teacherId });
    // 1 of 1 present: nobody is short.
    expect((await download(actor(teacherId, "teacher"))).status).toBe(404);
    await absentRecord();
    await absentRecord();
    // 1 of 3 (33%): short, and needs 5 in a row to reach 75%.
    const response = await download(actor(adminId, "admin"));
    expect(response.status).toBe(200);
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(await response.arrayBuffer());
    const sheet = book.getWorksheet("Low attendance")!;
    expect(sheet.getRow(1).values).toEqual(expect.arrayContaining(["Roll number", "Student", "Subject", "Classes in a row to reach 75%"]));
    expect(sheet.getRow(2).values).toEqual(expect.arrayContaining(["Operating Systems (OS-2212) · Lecture", "1/3", "5"]));
    expect(await data.auditEvents.countDocuments({ institutionId, action: "LOW_ATTENDANCE_EXPORTED" })).toBe(1);
    expect((await download(actor(studentId, "student"))).status).toBe(403);
  });

  it("lets the teacher delete a session started by mistake, with everything in it, within a day", async () => {
    const data = collections(state.database!);
    const session = await (await createSession()).json();
    const sessionId = new ObjectId(session.id);
    const remove = (user: AppUser, id = session.id) => requestUsers.run(user, () => deleteSession(request(`/api/v1/sessions/${id}`, "DELETE", {}), { params: Promise.resolve({ id }) }));
    const read = await requestUsers.run(actor(teacherId, "teacher"), () => readSession(get(`/api/v1/sessions/${session.id}`), { params: Promise.resolve({ id: session.id }) }));
    expect((await read.json()).canDelete).toBe(true);
    await data.attendanceRecords.updateOne({ sessionId, studentId }, { $set: { status: "PRESENT_UNVERIFIED", reason: "OUTSIDE_THRESHOLD", checkedInAt: new Date() } });

    expect((await remove(actor(new ObjectId(), "teacher"))).status).toBe(403);
    expect(await (await remove(actor(teacherId, "teacher"))).json()).toEqual({ ok: true, students: 1 });
    expect(await data.attendanceSessions.findOne({ _id: sessionId })).toBeNull();
    expect(await data.attendanceRecords.countDocuments({ sessionId })).toBe(0);
    expect(await data.auditEvents.findOne({ resourceId: sessionId, action: "ATTENDANCE_SESSION_DELETED" })).toMatchObject({ before: { students: 1, present: 1, className: "CS-1" } });
    expect((await remove(actor(teacherId, "teacher"))).status).toBe(404);

    // A day later it is part of the record.
    const old = await (await createSession()).json();
    await finalizeSession({ institutionId, sessionId: new ObjectId(old.id), actorId: teacherId });
    await data.attendanceSessions.updateOne({ _id: new ObjectId(old.id) }, { $set: { openedAt: new Date(Date.now() - 25 * 60 * 60 * 1000) } });
    expect((await remove(actor(teacherId, "teacher"), old.id)).status).toBe(409);
    expect(await data.attendanceSessions.countDocuments({ _id: new ObjectId(old.id) })).toBe(1);
  });

  it("lets the teacher mark a doubtful check-in absent after closing, without touching anyone else", async () => {
    const data = collections(state.database!);
    const session = await (await createSession()).json();
    const sessionId = new ObjectId(session.id);
    await data.attendanceRecords.updateOne({ sessionId, studentId }, { $set: { status: "PRESENT_UNVERIFIED", reason: "STUDENT_ACCURACY_LOW", checkedInAt: new Date() } });
    await finalizeSession({ institutionId, sessionId, actorId: teacherId });
    const record = (await data.attendanceRecords.findOne({ sessionId, studentId }))!;
    const absent = await requestUsers.run(actor(teacherId, "teacher"), () => markPresentInSession(request(`/api/v1/sessions/${session.id}/mark-present`, "POST", { recordIds: [record._id.toString()], status: "ABSENT" }), { params: Promise.resolve({ id: session.id }) }));
    expect(await absent.json()).toEqual({ marked: 1 });
    expect(await data.attendanceRecords.findOne({ _id: record._id })).toMatchObject({ status: "ABSENT", reason: "Not confirmed by teacher in review." });
  });

  it("counts each college's pilot use for the operator, and groups errors without personal details", async () => {
    const data = collections(state.database!);
    const session = await (await createSession()).json();
    const sessionId = new ObjectId(session.id);
    const opened = (await data.attendanceSessions.findOne({ _id: sessionId }))!.openedAt;
    await data.attendanceRecords.updateOne({ sessionId, studentId }, { $set: { status: "PRESENT_VERIFIED", reason: "WITHIN_THRESHOLD", checkedInAt: new Date(opened.getTime() + 40_000) } });
    const now = new Date();
    await data.userDevices.insertOne({ institutionId, userId: studentId, role: "student", deviceHash: "a".repeat(64), platform: "android", browser: "chrome", osVersion: "14", installed: true, notificationPermission: "granted", push: { endpoint: "https://fcm.googleapis.com/fcm/send/x", p256dh: "k", auth: "a" }, lastSeenAt: now, createdAt: now, updatedAt: now });

    const [mine, other] = await pilotOverview(data, 7);
    expect(mine).toMatchObject({ name: "College A", students: 1, teachers: 1, studentsOnApp: 1, installed: 1, notificationsOn: 1, sessions: 1, activeTeachers: 1, records: 1, present: 1, checkIns: 1, verified: 1, medianCheckInSeconds: 40 });
    expect(other).toMatchObject({ name: "College B", sessions: 0, students: 0 });
    const detail = (await collegePilotDetail(data, institutionId, 7))!;
    expect(detail.days).toHaveLength(7);
    expect(detail.days.at(-1)).toMatchObject({ sessions: 1, checkIns: 1 });
    expect(detail.classes).toEqual([expect.objectContaining({ label: "CS-1 · 2026-2030", students: 1, installed: 1, sessions: 1, verified: 1 })]);
    expect(detail.teachers).toEqual([expect.objectContaining({ id: teacherId.toString(), sessions: 1, totalSessions: 1, device: null })]);
    const step = (funnel: typeof detail.studentFunnel, key: string) => funnel.steps.find((item) => item.key === key)?.count;
    expect([step(detail.studentFunnel, "joined"), step(detail.studentFunnel, "used"), step(detail.studentFunnel, "installed"), step(detail.studentFunnel, "notifications"), step(detail.studentFunnel, "attendance")]).toEqual([1, 1, 1, 1, 1]);
    expect([step(detail.teacherFunnel, "joined"), step(detail.teacherFunnel, "used"), step(detail.teacherFunnel, "attendance")]).toEqual([1, 0, 1]);
    expect(detail.setup).toMatchObject({ admins: 1, programs: 1, classes: 1, subjects: 2, batches: 1, pendingApproval: 1 });

    const webhook = vi.fn(async () => new Response("ok"));
    vi.stubGlobal("fetch", webhook);
    vi.stubEnv("ALERT_WEBHOOK_URL", "https://hooks.example.test/alert");
    try {
      for (let index = 0; index < 3; index += 1) await recordError({ source: "api", route: `/api/v1/sessions/${sessionId}`, method: "PATCH", message: "TypeError: cannot read x of student@example.com" });
    } finally { vi.unstubAllGlobals(); vi.stubEnv("ALERT_WEBHOOK_URL", ""); }
    const saved = await data.errorEvents.find().toArray();
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ route: "/api/v1/sessions/:id", message: "TypeError: cannot read x of <email>", count: 3 });
    // One alert for the three.
    expect(webhook).toHaveBeenCalledTimes(1);
    expect((await pilotHealth(data)).errorsToday).toBe(3);
  });

  it("records the funnel compactly: first-time milestones, daily counts of failures, and opened invitations", async () => {
    const data = collections(state.database!);
    const send = (body: Record<string, string>, user: AppUser | null = actor(studentId, "student")) => requestUsers.run(user as AppUser, () => funnelEvent(request("/api/v1/funnel-events", "POST", body)));
    expect((await send({ event: "location_allowed" })).status).toBe(200);
    expect((await send({ event: "location_allowed" })).status).toBe(200);
    expect((await send({ event: "check_in_failed", reason: "location_blocked" })).status).toBe(200);
    expect((await send({ event: "check_in_failed", reason: "location_blocked" })).status).toBe(200);
    expect((await send({ event: "not_a_real_event" })).status).toBe(400);
    const milestones = await data.userMilestones.find({ userId: studentId }).toArray();
    expect(milestones).toHaveLength(1);
    expect(milestones[0].steps.locationAllowed).toBeInstanceOf(Date);
    expect(await data.funnelCounters.findOne({ institutionId, event: "check_in_failed", reason: "location_blocked" })).toMatchObject({ count: 2, role: "student" });

    // The server counts its own failures: a wrong code.
    state.user = actor(studentId, "student");
    expect((await checkIn(request("/api/v1/check-ins", "POST", { code: "000000", location: null }))).status).toBe(404);
    expect(await data.funnelCounters.findOne({ institutionId, event: "check_in_failed", reason: "code_wrong" })).toMatchObject({ count: 1 });

    // Opening an invitation link needs no account.
    state.user = actor(adminId, "admin");
    const invitation = await (await issueInvite(request("/api/v1/staff-invites", "POST", { email: "opener@test.example", role: "student", sendEmail: false, studentPlacement: { fullName: "Link Opener", rollNumber: "OPEN-1", enrollmentNumber: "EN-OPEN-1", programId: programId.toString(), batchId: batchId.toString(), domainId: domainId.toString(), classId: classId.toString() } }))).json();
    const token = new URL(invitation.inviteUrl).pathname.split("/").pop()!;
    expect((await send({ event: "invite_opened", token }, null)).status).toBe(200);
    expect((await data.staffInvites.findOne({ _id: new ObjectId(invitation.invite.id) }))?.openedAt).toBeInstanceOf(Date);

    const detail = (await collegePilotDetail(data, institutionId, 7))!;
    const step = (key: string) => detail.studentFunnel.steps.find((item) => item.key === key)?.count;
    expect([step("invited"), step("opened"), step("location")]).toEqual([1, 1, 1]);
    expect(detail.problems).toEqual(expect.arrayContaining([{ event: "check_in_failed", reason: "location_blocked", role: "student", count: 2 }]));
  });

  it("gives the session's teacher a quick look at a student, and lists today's sessions", async () => {
    const absence = await absentRecord();
    const live = await (await createSession()).json();
    const look = (user: AppUser) => requestUsers.run(user, () => studentQuickLook(get(`/api/v1/sessions/${live.id}/students/${studentId}`), { params: Promise.resolve({ id: live.id, studentId: studentId.toString() }) }));
    const body = await (await look(actor(teacherId, "teacher"))).json();
    expect(body).toMatchObject({ subject: "Operating Systems", sessionType: "LECTURE", present: 0, total: 1, percentage: 0, minimumPercent: 75 });
    expect(body.recent).toHaveLength(1);
    expect(body.recent[0].status).toBe("ABSENT");
    expect((await look(actor(new ObjectId(), "teacher"))).status).toBe(403);
    expect((await look(actor(adminId, "admin"))).status).toBe(200);
    // The roster names students by their record in the session; that works the same.
    const record = (await collections(state.database!).attendanceRecords.findOne({ sessionId: new ObjectId(live.id), studentId }))!;
    const byRecord = await requestUsers.run(actor(teacherId, "teacher"), () => studentQuickLook(get(`/api/v1/sessions/${live.id}/students/${record._id}`), { params: Promise.resolve({ id: live.id, studentId: record._id.toString() }) }));
    expect(await byRecord.json()).toMatchObject({ present: 0, total: 1 });

    const todayList = await getTeacherToday(actor(teacherId, "teacher"));
    expect(todayList.map((item) => item.id)).toEqual([absence.sessionId.toString(), live.id]);
    expect(todayList[1]).toMatchObject({ state: "OPEN", present: 0, total: 1, title: "Operating Systems", sessionType: "LECTURE" });
  });

  describe("attendance notifications", () => {
    const phone = (token: string) => `cb_device=${token.padEnd(43, "x")}`;
    const report = (user: AppUser, cookie: string, body: Record<string, unknown>) => {
      const base = request("/api/v1/devices", "POST", { platform: "android", browser: "chrome", osVersion: "14", installed: false, notificationPermission: "granted", ...body });
      const headers = new Headers(base.headers);
      headers.set("cookie", cookie);
      return requestUsers.run(user, () => reportDevice(new Request(base, { headers })));
    };
    const subscription = (id: string) => ({ endpoint: `https://fcm.googleapis.com/fcm/send/${id}`, keys: { p256dh: "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM", auth: "tBHItJI5svbpez7KI4CCXg" } });

    beforeEach(() => {
      pushes.sent.length = 0;
      pushes.failFor.clear();
      vi.stubEnv("VAPID_PUBLIC_KEY", "test-public-key");
      vi.stubEnv("VAPID_PRIVATE_KEY", "test-private-key");
      // These tests are about web push; the mobile app's push has its own test below.
      vi.stubEnv("EXPO_PUSH_DISABLED", "true");
    });
    // Leave the other tests without notification keys (APP_BASE_URL, stubbed for the whole file, stays).
    afterEach(() => { vi.stubEnv("VAPID_PUBLIC_KEY", ""); vi.stubEnv("VAPID_PRIVATE_KEY", ""); vi.stubEnv("EXPO_PUSH_DISABLED", "true"); vi.unstubAllGlobals(); });

    it("records coarse device facts and keeps one phone's subscription with one account", async () => {
      const data = collections(state.database!);
      const student = actor(studentId, "student");
      expect((await report(student, phone("a"), { push: { endpoint: "https://attacker.example/collect", keys: subscription("x").keys } })).status).toBe(400);
      expect(await (await report(student, phone("a"), { platform: "ios", browser: "safari", osVersion: "17.4", installed: true, push: subscription("one") })).json()).toEqual({ notifications: true });
      expect(await data.userDevices.findOne({ userId: studentId })).toMatchObject({ platform: "ios", browser: "safari", osVersion: "17.4", installed: true, role: "student", push: { endpoint: subscription("one").endpoint } });
      // Reporting again without a subscription keeps it; push: null turns it off.
      expect(await (await report(student, phone("a"), { platform: "ios", browser: "safari", osVersion: "17.4", installed: true })).json()).toEqual({ notifications: true });

      // A classmate signs in on the same phone and turns notifications on: the subscription moves to them.
      const [friend] = await seedStudents(1);
      await report(actor(friend, "student"), phone("a"), { push: subscription("one") });
      expect((await data.userDevices.findOne({ userId: studentId }))?.push).toBeNull();
      expect((await data.userDevices.findOne({ userId: friend }))?.push?.endpoint).toBe(subscription("one").endpoint);
      // A teacher signing in on that phone doesn't take the student's subscription (teachers get no notifications).
      expect(await (await report(actor(teacherId, "teacher"), phone("a"), { push: subscription("one") })).json()).toEqual({ notifications: false });
      expect((await data.userDevices.findOne({ userId: friend }))?.push?.endpoint).toBe(subscription("one").endpoint);
      expect(await (await report(actor(friend, "student"), phone("a"), { push: null })).json()).toEqual({ notifications: false });
      const status = await (await requestUsers.run(student, () => deviceStatus(new Request("https://collegebox.test/api/v1/devices", { headers: { cookie: phone("a") } })))).json();
      expect(status).toEqual({ publicKey: "test-public-key", nativePush: false, notifications: false });
    });

    it("sends attendance notifications to the mobile app through Expo push, and forgets uninstalled apps", async () => {
      vi.stubEnv("VAPID_PUBLIC_KEY", "");
      vi.stubEnv("EXPO_PUSH_DISABLED", "");
      const data = collections(state.database!);
      const sent: { to: string; title: string; data: { url: string }; ttl: number; priority: string }[] = [];
      vi.stubGlobal("fetch", vi.fn(async (_url: string, init: { body: string }) => {
        const messages = JSON.parse(init.body) as typeof sent;
        sent.push(...messages);
        return new Response(JSON.stringify({ data: messages.map((message) => (message.to.includes("Uninstalled") ? { status: "error", details: { error: "DeviceNotRegistered" } } : { status: "ok" })) }), { status: 200 });
      }));
      const app = (token: string) => ({ platform: "android", browser: "other", installed: true, nativePush: { provider: "expo", token: `ExponentPushToken[${token}]` } });
      const [gone] = await seedStudents(1);
      expect((await report(actor(studentId, "student"), phone("s"), { nativePush: { provider: "expo", token: "not-a-token" } })).status).toBe(400);
      expect(await (await report(actor(studentId, "student"), phone("s"), app("StudentPhone123"))).json()).toEqual({ notifications: true });
      await report(actor(gone, "student"), phone("g"), app("UninstalledPhone1"));
      // Teachers get no notifications, so their app token isn't kept.
      expect(await (await report(actor(teacherId, "teacher"), phone("t"), app("TeacherPhone1234"))).json()).toEqual({ notifications: false });

      const session = await (await createSession()).json();
      await vi.waitFor(() => expect(sent).toHaveLength(2));
      // The test session is manual attendance, so the notice says it has started.
      expect(session.id).toBeTruthy();
      expect(sent.find((message) => message.to === "ExponentPushToken[StudentPhone123]")).toMatchObject({ title: "Operating Systems · Lecture: attendance started", data: { url: "/student" }, priority: "high" });
      await vi.waitFor(async () => expect((await data.userDevices.findOne({ userId: gone }))?.nativePush).toBeNull());
      expect((await data.userDevices.findOne({ userId: studentId }))?.nativePush).toEqual({ provider: "expo", token: "ExponentPushToken[StudentPhone123]" });
    });

    it("notifies students on the roster when attendance opens, and only until the window closes", async () => {
      const data = collections(state.database!);
      const [checkedIn, other] = await seedStudents(2);
      await report(actor(studentId, "student"), phone("s"), { push: subscription("student") });
      await report(actor(checkedIn, "student"), phone("c"), { push: subscription("checked-in") });
      await report(actor(other, "student"), phone("o"), { push: subscription("gone") });
      await report(actor(teacherId, "teacher"), phone("t"), { push: subscription("teacher") });
      vi.stubEnv("VAPID_PUBLIC_KEY", "");
      const session = await (await createSession()).json();
      vi.stubEnv("VAPID_PUBLIC_KEY", "test-public-key");
      await requestUsers.run(actor(checkedIn, "student"), () => checkIn(request("/api/v1/check-ins", "POST", { code: session.code, location: null })));
      pushes.failFor.set(subscription("gone").endpoint, 410);

      const result = await notifySessionOpened(state.database!, institutionId, new ObjectId(session.id), teacherId);
      // Only students still waiting are notified (not the one who already checked in, nor the teacher).
      expect(result).toEqual({ devices: 2, sent: 1, removed: 1 });
      expect(pushes.sent.map((push) => push.endpoint)).toEqual([subscription("student").endpoint]);
      expect(JSON.parse(pushes.sent[0].payload)).toEqual({ title: "Operating Systems · Lecture: attendance is open", body: "5 minutes to check in. Tap to check in from the classroom.", url: `/student/check-in?session=${session.id}`, tag: `session-${session.id}` });
      expect(pushes.sent[0].options).toMatchObject({ urgency: "high", topic: session.id });
      expect(Number(pushes.sent[0].options.TTL)).toBeGreaterThan(240);
      expect(Number(pushes.sent[0].options.TTL)).toBeLessThanOrEqual(300);
      expect((await data.userDevices.findOne({ userId: other }))?.push).toBeNull();
      expect(await data.auditEvents.findOne({ action: "SESSION_NOTIFICATIONS_SENT" })).toMatchObject({ after: { devices: 2, sent: 1, removed: 1 } });

      // Without keys nothing is sent; with the code required the notification sends students to type it.
      vi.stubEnv("VAPID_PRIVATE_KEY", "");
      expect(await notifySessionOpened(state.database!, institutionId, new ObjectId(session.id), teacherId)).toEqual({ devices: 0, sent: 0, removed: 0 });
      expect(sessionOpenedNotice({ id: "s1", subjectName: "Databases", className: "CSE-1", sessionType: "LAB", labGroupName: "G2", requireCode: true, minutes: 8 })).toEqual({ title: "Databases · Lab · G2: attendance is open", body: "8 minutes to check in. Type the code shown in class.", url: "/student/check-in?session=s1", tag: "session-s1" });

      const summary = await studentPhoneSummary(data, institutionId);
      expect(summary).toMatchObject({ reported: 3, android: 3, iphone: 0, notificationsOn: 2 });
    });

    it("tells a student when the teacher decides, at most twice a day", async () => {
      await report(actor(studentId, "student"), phone("s"), { push: subscription("student") });
      const [first, second, third] = [await absentRecord(), await absentRecord(), await absentRecord()];
      const payloads = () => pushes.sent.map((push) => JSON.parse(push.payload) as { title: string; body: string; url: string });
      // Starting those classes sent "attendance is open" notifications, which don't count.
      await new Promise((resolve) => setTimeout(resolve, 100));
      pushes.sent.length = 0;

      // A request approved: one notification, to the student's phone.
      await raise(first._id);
      expect((await decide((await latestRequest(first._id)).id, { decision: "approve" })).status).toBe(200);
      await vi.waitFor(() => expect(pushes.sent).toHaveLength(1));
      expect(payloads()[0]).toMatchObject({ title: "Operating Systems · Lecture: request approved", url: "/student/regularize?tab=status" });
      expect(pushes.sent[0].options).toMatchObject({ urgency: "normal", TTL: 86400 });

      // A check-in waiting for review, marked absent by the teacher.
      await collections(state.database!).attendanceRecords.updateOne({ _id: second._id }, { $set: { status: "PRESENT_UNVERIFIED" } });
      const reviewed = await requestUsers.run(actor(teacherId, "teacher"), () => reviewRecord(request(`/api/v1/attendance-records/${second._id}`, "PATCH", { status: "ABSENT", reason: "Not seen in class" }), { params: Promise.resolve({ id: second._id.toString() }) }));
      expect(reviewed.status).toBe(200);
      await vi.waitFor(() => expect(pushes.sent).toHaveLength(2));
      expect(payloads()[1]).toMatchObject({ title: "Operating Systems · Lecture: marked absent", body: expect.stringContaining("Not seen in class") });

      // A third decision the same day is not sent (the student still sees it in the app).
      await raise(third._id);
      expect((await decide((await latestRequest(third._id)).id, { decision: "reject", note: "Bring a note" })).status).toBe(200);
      await vi.waitFor(async () => expect(await collections(state.database!).regularizationRequests.countDocuments({ recordId: third._id, status: "REJECTED" })).toBe(1));
      await new Promise((resolve) => setTimeout(resolve, 200));
      expect(pushes.sent).toHaveLength(2);
      expect(await collections(state.database!).auditEvents.countDocuments({ action: "STUDENT_NOTIFIED", resourceId: studentId })).toBe(2);
    });

    it("lets the teacher remind students who haven't checked in, at most every two minutes", async () => {
      const [checkedIn] = await seedStudents(1);
      await report(actor(studentId, "student"), phone("s"), { push: subscription("student") });
      await report(actor(checkedIn, "student"), phone("c"), { push: subscription("checked-in") });
      vi.stubEnv("VAPID_PUBLIC_KEY", "");
      const session = await (await createSession()).json();
      vi.stubEnv("VAPID_PUBLIC_KEY", "test-public-key");
      await requestUsers.run(actor(checkedIn, "student"), () => checkIn(request("/api/v1/check-ins", "POST", { code: session.code, location: null })));
      const remind = (who = actor(teacherId, "teacher")) => requestUsers.run(who, () => updateSession(request(`/api/v1/sessions/${session.id}`, "PATCH", { action: "remind" }), { params: Promise.resolve({ id: session.id }) }));

      expect((await remind(actor(studentId, "student"))).status).toBe(403);
      const first = await remind();
      expect(first.status).toBe(200);
      expect(await first.json()).toMatchObject({ devices: 1, sent: 1, retryAfterSeconds: 120 });
      expect(pushes.sent.map((push) => push.endpoint)).toEqual([subscription("student").endpoint]);
      expect(JSON.parse(pushes.sent[0].payload)).toMatchObject({ title: "Operating Systems · Lecture: 5 minutes left", body: "You haven't checked in yet. Tap to check in from the classroom.", tag: `session-${session.id}` });
      const again = await remind();
      expect(again.status).toBe(429);
      expect((await again.json()).retryAfterSeconds).toBeGreaterThan(100);
      expect(pushes.sent).toHaveLength(1);

      vi.stubEnv("VAPID_PRIVATE_KEY", "");
      expect((await remind()).status).toBe(503);
    });
  });
  it("issues a student ID card whose QR verifies, expires and stops working when the student leaves", async () => {
    const student = actor(studentId, "student");
    const card = await getStudentIdCard(student);
    expect(card).toMatchObject({ fullName: "Student 0", rollNumber: "R0", college: "College A", program: "Engineering", branch: "Computer Science" });

    const issued = await requestUsers.run(student, () => studentIdToken(new Request("https://collegebox.test/api/v1/student-id/token", { headers: { origin: "https://collegebox.test" } })));
    expect(issued.status).toBe(200);
    const { token, expiresAt } = await issued.json() as { token: string; expiresAt: number };
    expect(expiresAt).toBeGreaterThan(Date.now());

    // A scan shows the printed-ID details only: no date of birth, email or phone.
    const scan = await verifyStudentId(token);
    expect(scan.status).toBe("valid");
    if (scan.status === "valid") expect(Object.keys(scan.card)).not.toEqual(expect.arrayContaining(["dateOfBirth", "email", "phone"]));
    expect((await verifyStudentId(token, Date.now() + 6 * 60_000)).status).toBe("expired");
    expect((await verifyStudentId(`${token}x`)).status).toBe("invalid");

    // Teachers don't get a card, and a student who has left no longer verifies.
    expect((await requestUsers.run(actor(teacherId, "teacher"), () => studentIdToken(new Request("https://collegebox.test/api/v1/student-id/token", { headers: { origin: "https://collegebox.test" } })))).status).toBe(403);
    await collections(state.database!).memberships.updateOne({ institutionId, userId: studentId }, { $set: { status: "DEACTIVATED" } });
    expect((await verifyStudentId(token)).status).toBe("inactive");
  });
  it("lets a student request a roll number correction that an admin applies everywhere", async () => {
    const record = await absentRecord();
    const student = actor(studentId, "student");
    const ask = (body: unknown) => requestUsers.run(student, () => requestProfileCorrection(request("/api/v1/profile-corrections", "POST", body)));
    const decide = (id: string, body: unknown, user = actor(adminId, "admin")) => requestUsers.run(user, () => decideProfileCorrection(request(`/api/v1/profile-corrections/${id}`, "PATCH", body), { params: Promise.resolve({ id }) }));

    expect((await ask({ field: "rollNumber", value: "R0" })).status).toBe(400);
    const created = await ask({ field: "rollNumber", value: "R99", note: "My college ID says R99" });
    expect(created.status).toBe(201);
    const { id } = await created.json() as { id: string };
    expect((await ask({ field: "rollNumber", value: "R98" })).status).toBe(409);

    const pending = await listPendingCorrections(institutionId);
    expect(pending).toEqual([expect.objectContaining({ id, studentName: "Student 0", rollNumber: "R0", currentValue: "R0", requestedValue: "R99", applies: true })]);

    // Students and teachers can't decide; the admin's approval applies it to the profile and past records.
    expect((await decide(id, { action: "approve" }, student)).status).toBe(403);
    expect((await decide(id, { action: "approve" }, actor(teacherId, "teacher"))).status).toBe(403);
    expect((await decide(id, { action: "approve" })).status).toBe(200);
    const membership = await collections(state.database!).memberships.findOne({ institutionId, userId: studentId });
    expect(membership?.studentProfile).toMatchObject({ rollNumber: "R99", normalizedRollNumber: "r99" });
    expect((await collections(state.database!).attendanceRecords.findOne({ _id: record._id }))?.rollNumber).toBe("R99");
    expect((await collections(state.database!).auditEvents.findOne({ action: "PROFILE_CORRECTION_APPLIED" }))?.after).toMatchObject({ field: "rollNumber", value: "R99" });
    expect((await decide(id, { action: "decline" })).status).toBe(409);
    expect((await listMyCorrections(student))[0]).toMatchObject({ status: "APPLIED", requestedValue: "R99" });
  });

  it("refuses a roll number that belongs to someone else, and declines or marks other requests done", async () => {
    const student = actor(studentId, "student");
    const ask = (body: unknown) => requestUsers.run(student, () => requestProfileCorrection(request("/api/v1/profile-corrections", "POST", body)));
    const decide = (id: string, body: unknown) => requestUsers.run(actor(adminId, "admin"), () => decideProfileCorrection(request(`/api/v1/profile-corrections/${id}`, "PATCH", body), { params: Promise.resolve({ id }) }));

    // R1 is the pending student's roll number.
    const clash = await (await ask({ field: "rollNumber", value: "R1" })).json() as { id: string };
    const refused = await decide(clash.id, { action: "approve" });
    expect(refused.status).toBe(409);
    expect((await collections(state.database!).memberships.findOne({ institutionId, userId: studentId }))?.studentProfile?.rollNumber).toBe("R0");
    expect((await decide(clash.id, { action: "decline", note: "R1 is your friend's number" })).status).toBe(200);
    expect((await listMyCorrections(student))[0]).toMatchObject({ status: "DECLINED", adminNote: "R1 is your friend's number" });

    const classMove = await (await ask({ field: "class", value: "CSE-B" })).json() as { id: string };
    expect(await (await decide(classMove.id, { action: "approve" })).json()).toEqual({ status: "RESOLVED" });
    expect(await listPendingCorrections(institutionId)).toEqual([]);
  });
  it("gives the mobile app the same data as the website pages, without session secrets", async () => {
    const student = actor(studentId, "student");
    const teacher = actor(teacherId, "teacher");
    const get = async (handler: (request: Request) => Promise<Response>, user: AppUser, path: string) => {
      const response = await requestUsers.run(user, () => handler(new Request(`https://collegebox.test${path}`)));
      return { status: response.status, body: await response.json() };
    };
    const record = await absentRecord();

    const home = await get(mobileStudentHome, student, "/api/v1/mobile/student-home");
    expect(home.status).toBe(200);
    expect(home.body.report.subjects[0]).toMatchObject({ subject: "Operating Systems", absent: 1, requestable: 1, pendingRequests: 0 });
    expect(home.body.semesters.length).toBeGreaterThan(0);
    expect(home.body.recent[0]).toMatchObject({ id: record._id.toString(), status: "ABSENT", canRequestRegularization: true });
    expect((await get(mobileStudentHome, teacher, "/api/v1/mobile/student-home")).status).toBe(403);

    const history = await get(mobileStudentHistory, student, "/api/v1/mobile/student-history?status=absent");
    expect(history.body).toMatchObject({ rowTotal: 1, pageSize: 50, statusCounts: { absent: 1 } });
    expect((await get(mobileStudentHistory, student, "/api/v1/mobile/student-history?status=present")).body.rowTotal).toBe(0);
    const regularize = await get(mobileStudentRegularize, student, "/api/v1/mobile/student-regularize");
    expect(regularize.body.semester.classes[0]).toMatchObject({ recordId: record._id.toString(), requestable: true });

    const teacherHome = await get(mobileTeacherHome, teacher, "/api/v1/mobile/teacher-home");
    expect(teacherHome.body).toMatchObject({ counts: { total: 1 }, pendingRequests: 0, openSession: null });
    const sessions = await get(mobileTeacherSessions, teacher, "/api/v1/mobile/teacher-sessions");
    expect(sessions.body.total).toBe(1);
    // Only what the list shows: never the session code, location or Bluetooth key.
    expect(Object.keys(sessions.body.sessions[0]).sort()).toEqual(["batch", "bluetooth", "className", "id", "labGroupName", "manual", "opened", "openedAt", "program", "sessionType", "state", "subject", "term"]);
    const requests = await get(mobileTeacherRequests, teacher, "/api/v1/mobile/teacher-requests");
    expect(requests.body).toMatchObject({ pending: [], selected: null, regularizable: null });
    const reports = await get(mobileTeacherReports, teacher, `/api/v1/mobile/teacher-reports?tab=register&class=${encodeURIComponent(requests.body.options[0].value)}`);
    expect(reports.body.register).toBeTruthy();
    expect(reports.body.register).not.toHaveProperty("institutionId");
    expect((await get(mobileOnboarding, student, "/api/v1/mobile/onboarding")).body.state).toBe("done");
  });

  it("signs the app's web view in for the credit pages only, for an hour", async () => {
    sessionCookies.length = 0;
    const token = "a".repeat(40);
    const open = (user: AppUser, to: string, authorization: string | null = `Bearer ${token}`) => requestUsers.run(user, () => mobileWebSession(new Request(`https://collegebox.test/api/v1/mobile/web-session?to=${encodeURIComponent(to)}`, { headers: authorization ? { authorization } : {} })));
    const student = actor(studentId, "student");
    const opened = await open(student, "/student/credit");
    expect(opened.status).toBe(303);
    expect(opened.headers.get("location")).toBe("https://collegebox.test/student/credit");
    expect(opened.headers.get("set-cookie")).toMatch(/collegebox_session=session-cookie-value;.*Max-Age=3600/i);
    expect(sessionCookies).toEqual([{ token, expiresIn: 3_600_000 }]);
    expect((await open(student, "/student/credit/magic-pay")).status).toBe(303);
    // Nothing else, nobody else, and never without the app's bearer token.
    expect((await open(student, "/admin")).status).toBe(400);
    expect((await open(student, "https://evil.example/student/credit")).status).toBe(400);
    expect((await open(student, "/student/credit", null)).status).toBe(401);
    expect((await open(actor(teacherId, "teacher"), "/student/credit")).status).toBe(403);
    expect(sessionCookies).toHaveLength(2);
  });

  it("runs a Bluetooth session: only the teacher gets the key, and only a student who heard it is verified", async () => {
    const teacher = actor(teacherId, "teacher");
    const started = await requestUsers.run(teacher, () => createSession(crypto.randomUUID(), { manual: true, proximity: "BLUETOOTH", manualReason: undefined }));
    expect(started.status).toBe(201);
    const { id, bluetooth } = await started.json() as { id: string; bluetooth: { key: string; slotSeconds: number; uuidPrefix: string } };
    expect(bluetooth).toMatchObject({ slotSeconds: 10, uuidPrefix: "c0b1e9e5" });
    const stored = await collections(state.database!).attendanceSessions.findOne({ _id: new ObjectId(id) });
    expect(stored?.locationMode).toBe("BLUETOOTH");
    expect(JSON.stringify(stored?.bluetoothKey)).not.toContain(bluetooth.key);

    const detail = async (user: AppUser) => (await requestUsers.run(user, () => sessionDetail(new Request(`https://collegebox.test/api/v1/sessions/${id}`), { params: Promise.resolve({ id }) }))).json() as Promise<{ bluetooth?: { key: string }; proximity: string }>;
    expect((await detail(teacher)).bluetooth?.key).toBe(bluetooth.key);
    expect((await detail(actor(adminId, "admin"))).bluetooth).toBeUndefined();

    const student = actor(studentId, "student");
    const checkInWith = (body: Record<string, unknown>) => requestUsers.run(student, () => checkIn(request("/api/v1/check-ins", "POST", { sessionId: id, location: null, ...body })));
    const browser = await checkInWith({});
    expect(browser.status).toBe(403);
    expect((await browser.json()).code).toBe("APP_REQUIRED");
    const otherKey = Buffer.alloc(32, 3).toString("base64");
    const wrong = await checkInWith({ bluetooth: { sightings: [{ uuid: bleUuidForSlot(otherKey, bleSlot(Date.now())), rssi: -60 }] } });
    expect(wrong.status).toBe(422);
    expect((await wrong.json()).code).toBe("BLUETOOTH_NOT_FOUND");
    expect((await collections(state.database!).attendanceRecords.findOne({ institutionId, sessionId: new ObjectId(id), studentId }))?.status).toBe("NOT_MARKED");

    const heard = await checkInWith({ bluetooth: { sightings: [{ uuid: "0000180d-0000-1000-8000-00805f9b34fb", rssi: -40 }, { uuid: bleUuidForSlot(bluetooth.key, bleSlot(Date.now())), rssi: -67 }] } });
    expect(heard.status).toBe(201);
    expect(await heard.json()).toMatchObject({ status: "PRESENT_VERIFIED", reason: "BLUETOOTH_VERIFIED" });
    expect(await collections(state.database!).locationEvidence.countDocuments({ sessionId: new ObjectId(id) })).toBe(0);
  });
});
