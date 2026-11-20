import type { CreateIndexesOptions, Document, IndexSpecification } from "mongodb";
import { collectionNames, MILESTONES, type CollectionName } from "@/lib/db/models";

const objectId = { bsonType: "objectId" };
const date = { bsonType: "date" };
const string = { bsonType: "string" };
const nullableString = { bsonType: ["string", "null"] };
const number = { bsonType: ["int", "long", "double", "decimal"] };
const nullableNumber = { bsonType: ["int", "long", "double", "decimal", "null"] };
const timestamps = { createdAt: date, updatedAt: date };

function objectSchema(required: string[], properties: Document): Document {
  return {
    bsonType: "object",
    additionalProperties: false,
    required,
    properties: { _id: objectId, ...properties },
  };
}

const studentProfile = objectSchema(
  ["fullName", "dateOfBirth", "gender", "rollNumber", "normalizedRollNumber", "programId", "batchId", "domainId", "classId", "termId"],
  {
    fullName: string,
    dateOfBirth: date,
    gender: { enum: ["male", "female", "non-binary", "self-described", "prefer-not", null] },
    rollNumber: string,
    normalizedRollNumber: string,
    enrollmentNumber: string,
    normalizedEnrollmentNumber: string,
    programId: objectId,
    batchId: objectId,
    domainId: objectId,
    classId: objectId,
    termId: objectId,
    labGroupId: { bsonType: ["objectId", "null"] },
  },
);
delete studentProfile.properties._id;

const staffProfile = objectSchema(
  ["fullName", "designation", "employeeId", "phoneNumber"],
  {
    fullName: string,
    designation: string,
    employeeId: nullableString,
    normalizedEmployeeId: string,
    phoneNumber: nullableString,
  },
);
delete staffProfile.properties._id;

const staffPlacement = objectSchema(
  ["fullName", "designation", "employeeId", "normalizedEmployeeId", "phoneNumber"],
  { fullName: string, designation: string, employeeId: string, normalizedEmployeeId: string, phoneNumber: string },
);
delete staffPlacement.properties._id;

const labGroup = objectSchema(["_id", "name", "code"], { name: string, code: string });

const programClass = objectSchema(
  ["_id", "name", "normalizedName", "code"],
  { name: string, normalizedName: string, code: string, labGroups: { bsonType: "array", maxItems: 12, items: labGroup } },
);

const programDomain = objectSchema(
  ["_id", "name", "normalizedName", "code", "classes"],
  {
    name: string,
    normalizedName: string,
    code: string,
    classes: { bsonType: "array", minItems: 1, items: programClass },
  },
);

const encryptedLocation = objectSchema(
  ["algorithm", "keyVersion", "ciphertext", "iv", "tag"],
  {
    algorithm: { enum: ["AES-256-GCM"] },
    keyVersion: number,
    ciphertext: string,
    iv: string,
    tag: string,
  },
);
delete encryptedLocation.properties._id;

const studentPlacement = objectSchema(
  ["fullName", "rollNumber", "normalizedRollNumber", "programId", "batchId", "termId", "domainId", "classId"],
  { fullName: string, rollNumber: string, normalizedRollNumber: string, enrollmentNumber: string, normalizedEnrollmentNumber: string, programId: objectId, batchId: objectId, termId: objectId, domainId: objectId, classId: objectId, labGroupId: { bsonType: ["objectId", "null"] } },
);
delete studentPlacement.properties._id;

export const collectionValidators: Record<CollectionName, Document> = {
  platformOperators: objectSchema(["userId", "status", "createdAt", "updatedAt"], { userId: objectId, status: { enum: ["ACTIVE", "DEACTIVATED"] }, ...timestamps }),
  institutionApplications: objectSchema(
    ["institutionId", "applicantUserId", "applicantEmail", "collegeName", "website", "contactName", "contactPhone", "address", "status", "createdAt", "updatedAt"],
    { institutionId: objectId, applicantUserId: objectId, applicantEmail: string, collegeName: string, website: string, contactName: string, contactPhone: string, address: string, status: { enum: ["PENDING", "APPROVED", "REJECTED"] }, reviewReason: string, reviewedBy: objectId, reviewedAt: date, ...timestamps },
  ),
  emailOutbox: objectSchema(
    ["institutionId", "recipient", "kind", "status", "attempts", "payloadExpiresAt", "nextAttemptAt", "createdAt", "updatedAt", "expiresAt"],
    { institutionId: objectId, recipient: string, kind: { enum: ["INVITATION", "MEMBERSHIP_UPDATE", "APPLICATION_UPDATE"] }, status: { enum: ["QUEUED", "PROCESSING", "SENT", "DELIVERED", "BOUNCED", "FAILED", "CANCELLED"] }, attempts: number, encryptedPayload: encryptedLocation, payloadExpiresAt: date, nextAttemptAt: date, leaseUntil: date, inviteId: objectId, inviteVersion: number, providerMessageId: string, lastError: nullableString, deliveryEventAt: date, ...timestamps, expiresAt: date },
  ),
  rateLimitBuckets: objectSchema(["key", "hits", "expiresAt"], { key: string, hits: number, expiresAt: date }),
  users: objectSchema(
    ["firebaseUid", "email", "normalizedEmail", "displayName", "status", "createdAt", "updatedAt", "lastLoginAt"],
    {
      firebaseUid: string,
      email: string,
      normalizedEmail: string,
      displayName: string,
      avatarUrl: nullableString,
      activeInstitutionId: { bsonType: ["objectId", "null"] },
      status: { enum: ["ACTIVE", "DEACTIVATED"] },
      ...timestamps,
      lastLoginAt: date,
    },
  ),
  institutions: objectSchema(
    ["name", "slug", "timezone", "registrationStatus", "status", "createdAt", "updatedAt"],
    {
      name: string,
      slug: string,
      timezone: string,
      registrationStatus: { enum: ["PENDING", "APPROVED", "REJECTED"] },
      status: { enum: ["ACTIVE", "INACTIVE"] },
      createdByUserId: objectId,
      minimumAttendancePercent: { bsonType: ["int", "long", "double"], minimum: 1, maximum: 100 },
      ...timestamps,
    },
  ),
  memberships: objectSchema(
    ["institutionId", "userId", "role", "status", "createdAt", "updatedAt"],
    {
      institutionId: objectId,
      userId: objectId,
      role: { enum: ["student", "teacher", "admin"] },
      status: { enum: ["INVITED", "PENDING", "APPROVED", "REJECTED", "DEACTIVATED"] },
      studentProfile,
      staffProfile,
      studentInviteId: objectId,
      ...timestamps,
    },
  ),
  staffInvites: objectSchema(
    ["institutionId", "normalizedEmail", "tokenHash", "role", "status", "expiresAt", "createdAt", "updatedAt"],
    {
      institutionId: objectId,
      normalizedEmail: nullableString,
      tokenHash: string,
      role: { enum: ["student", "teacher", "admin"] },
      studentPlacement,
      staffPlacement,
      deliveryVersion: number,
      status: { enum: ["ACTIVE", "ACCEPTED", "REVOKED"] },
      createdByUserId: objectId,
      expiresAt: date,
      acceptedAt: date,
      acceptedByUserId: objectId,
      openedAt: date,
      ...timestamps,
    },
  ),
  programs: objectSchema(
    ["institutionId", "name", "normalizedName", "durationYears", "domains", "status", "createdAt", "updatedAt"],
    { institutionId: objectId, name: string, normalizedName: string, code: nullableString, durationYears: number, domains: { bsonType: "array", minItems: 1, items: programDomain }, status: { enum: ["ACTIVE", "INACTIVE"] }, ...timestamps },
  ),
  academicTerms: objectSchema(
    ["institutionId", "programId", "sequenceNumber", "name", "normalizedName", "status", "createdAt", "updatedAt"],
    { institutionId: objectId, programId: objectId, sequenceNumber: number, name: string, normalizedName: string, status: { enum: ["ACTIVE", "INACTIVE"] }, ...timestamps },
  ),
  batches: objectSchema(
    ["institutionId", "programId", "label", "startYear", "endYear", "activeTermId", "status", "createdAt", "updatedAt"],
    { institutionId: objectId, programId: objectId, label: string, startYear: number, endYear: number, activeTermId: objectId, status: { enum: ["ACTIVE", "INACTIVE"] }, ...timestamps },
  ),
  subjects: objectSchema(
    ["institutionId", "programId", "code", "name", "status", "createdAt", "updatedAt"],
    { institutionId: objectId, programId: objectId, code: string, name: string, status: { enum: ["ACTIVE", "INACTIVE"] }, ...timestamps },
  ),
  studentEnrollments: objectSchema(
    ["institutionId", "programId", "termId", "batchId", "domainId", "classId", "userId", "status", "createdAt", "updatedAt"],
    {
      institutionId: objectId,
      programId: objectId,
      termId: objectId,
      batchId: objectId,
      domainId: objectId,
      classId: objectId,
      userId: objectId,
      status: { enum: ["INVITED", "PENDING", "APPROVED", "REJECTED", "DEACTIVATED"] },
      labGroupId: { bsonType: ["objectId", "null"] },
      ...timestamps,
    },
  ),
  attendanceSessions: objectSchema(
    ["institutionId", "programId", "programName", "batchId", "batchLabel", "termId", "termName", "domainId", "domainName", "classId", "className", "classCode", "teacherId", "teacherName", "teacherLocationEvidenceId", "code", "state", "durationMinutes", "openedAt", "closesAt", "createdAt", "updatedAt"],
    {
      institutionId: objectId,
      programId: objectId,
      programName: string,
      batchId: objectId,
      batchLabel: string,
      termId: objectId,
      termName: string,
      domainId: objectId,
      domainName: string,
      classId: objectId,
      className: string,
      classCode: string,
      subjectId: objectId,
      subjectName: string,
      subjectCode: string,
      sessionType: { enum: ["LECTURE", "LAB"] },
      labGroupId: { bsonType: ["objectId", "null"] },
      labGroupName: nullableString,
      teacherId: objectId,
      teacherName: string,
      teacherLocationEvidenceId: { bsonType: ["objectId", "null"] },
      locationMode: { enum: ["GPS", "MANUAL", "BLUETOOTH"] },
      // Bluetooth sessions (started from the mobile app): the broadcast key, encrypted at rest.
      bluetoothKey: encryptedLocation,
      manualReason: nullableString,
      requestKey: string,
      openSlotKey: string,
      code: { bsonType: "string", pattern: "^[0-9]{6}$" },
      state: { enum: ["OPEN", "CLOSED", "CANCELLED"] },
      durationMinutes: number,
      openedAt: date,
      closesAt: date,
      closedAt: date,
      requireCode: { bsonType: "bool" },
      ...timestamps,
    },
  ),
  attendanceRecords: objectSchema(
    ["institutionId", "sessionId", "studentId", "enrollmentId", "status", "createdAt", "updatedAt"],
    {
      institutionId: objectId,
      sessionId: objectId,
      studentId: objectId,
      enrollmentId: objectId,
      studentName: string,
      rollNumber: string,
      status: { enum: ["NOT_MARKED", "PRESENT_VERIFIED", "PRESENT_UNVERIFIED", "PRESENT_MANUAL", "ABSENT"] },
      reason: nullableString,
      distanceMetres: nullableNumber,
      checkedInAt: date,
      reviewedBy: objectId,
      reviewedAt: date,
      regularizedAt: date,
      regularizedBy: { enum: ["STUDENT_REQUEST", "TEACHER"] },
      deviceHash: string,
      ...timestamps,
    },
  ),
  regularizationRequests: objectSchema(
    ["institutionId", "recordId", "sessionId", "studentId", "teacherId", "termId", "attempt", "reason", "status", "createdAt", "updatedAt"],
    {
      institutionId: objectId,
      recordId: objectId,
      sessionId: objectId,
      studentId: objectId,
      teacherId: objectId,
      termId: objectId,
      attempt: { bsonType: ["int", "long", "double"], minimum: 1, maximum: 2 },
      reason: string,
      groupId: objectId,
      subjectId: { bsonType: ["objectId", "null"] },
      sessionType: { enum: ["LECTURE", "LAB"] },
      status: { enum: ["PENDING", "APPROVED", "REJECTED", "CLOSED"] },
      decidedBy: objectId,
      decidedAt: date,
      decisionNote: nullableString,
      ...timestamps,
    },
  ),
  locationEvidence: objectSchema(
    ["institutionId", "sessionId", "actorId", "evidenceType", "encryptedLocation", "accuracyMetres", "createdAt", "expiresAt"],
    {
      institutionId: objectId,
      sessionId: objectId,
      attendanceRecordId: objectId,
      actorId: objectId,
      evidenceType: { enum: ["TEACHER_ANCHOR", "STUDENT_CHECK_IN"] },
      encryptedLocation,
      accuracyMetres: number,
      createdAt: date,
      expiresAt: date,
    },
  ),
  userDevices: objectSchema(
    ["institutionId", "userId", "role", "deviceHash", "platform", "browser", "installed", "notificationPermission", "lastSeenAt", "createdAt", "updatedAt"],
    {
      institutionId: objectId,
      userId: objectId,
      role: { enum: ["student", "teacher", "admin"] },
      deviceHash: { bsonType: "string", pattern: "^[0-9a-f]{64}$" },
      platform: { enum: ["android", "ios", "desktop", "other"] },
      browser: { enum: ["chrome", "safari", "samsung", "edge", "firefox", "other"] },
      osVersion: { bsonType: ["string", "null"], maxLength: 12 },
      installed: { bsonType: "bool" },
      notificationPermission: { enum: ["granted", "denied", "default", "unsupported"] },
      push: {
        bsonType: ["object", "null"],
        additionalProperties: false,
        required: ["endpoint", "p256dh", "auth"],
        properties: { endpoint: { bsonType: "string", maxLength: 1024 }, p256dh: { bsonType: "string", maxLength: 200 }, auth: { bsonType: "string", maxLength: 100 } },
      },
      nativePush: {
        bsonType: ["object", "null"],
        additionalProperties: false,
        required: ["provider", "token"],
        properties: { provider: { enum: ["expo"] }, token: { bsonType: "string", maxLength: 256 } },
      },
      lastSeenAt: date,
      ...timestamps,
    },
  ),
  userMilestones: objectSchema(
    ["institutionId", "userId", "role", "steps", "createdAt", "updatedAt"],
    {
      institutionId: objectId,
      userId: objectId,
      role: { enum: ["student", "teacher", "admin"] },
      steps: { bsonType: "object", additionalProperties: false, properties: Object.fromEntries(MILESTONES.map((key) => [key, date])) },
      ...timestamps,
    },
  ),
  profileCorrections: objectSchema(
    ["institutionId", "userId", "membershipId", "field", "currentValue", "requestedValue", "note", "status", "decidedBy", "decidedAt", "adminNote", "createdAt", "updatedAt"],
    {
      institutionId: objectId,
      userId: objectId,
      membershipId: objectId,
      field: { enum: ["fullName", "rollNumber", "enrollmentNumber", "class", "course", "semester", "other"] },
      currentValue: { bsonType: ["string", "null"], maxLength: 200 },
      requestedValue: { bsonType: "string", minLength: 1, maxLength: 200 },
      note: { bsonType: ["string", "null"], maxLength: 300 },
      status: { enum: ["PENDING", "APPLIED", "RESOLVED", "DECLINED"] },
      decidedBy: { bsonType: ["objectId", "null"] },
      decidedAt: { bsonType: ["date", "null"] },
      adminNote: { bsonType: ["string", "null"], maxLength: 300 },
      ...timestamps,
    },
  ),
  creditWaitlist: objectSchema(
    ["institutionId", "userId", "status", "consentVersion", "consentText", "joinedAt", "leftAt", "createdAt", "updatedAt"],
    {
      institutionId: objectId,
      userId: objectId,
      status: { enum: ["JOINED", "LEFT"] },
      consentVersion: { bsonType: "string", maxLength: 40 },
      consentText: { bsonType: "string", maxLength: 300 },
      joinedAt: date,
      leftAt: { bsonType: ["date", "null"] },
      ...timestamps,
    },
  ),
  funnelCounters: objectSchema(
    ["institutionId", "day", "event", "reason", "role", "count", "lastAt", "expiresAt"],
    {
      institutionId: { bsonType: ["objectId", "null"] },
      day: { bsonType: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
      event: { bsonType: "string", maxLength: 40 },
      reason: { bsonType: ["string", "null"], maxLength: 40 },
      role: { enum: ["student", "teacher", "admin", null] },
      count: number,
      lastAt: date,
      expiresAt: date,
    },
  ),
  errorEvents: objectSchema(
    ["signature", "day", "source", "route", "message", "count", "firstAt", "lastAt", "expiresAt"],
    {
      signature: { bsonType: "string", pattern: "^[0-9a-f]{32}$" },
      day: { bsonType: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
      source: { enum: ["server", "api", "browser"] },
      route: { bsonType: "string", maxLength: 200 },
      method: { bsonType: ["string", "null"], maxLength: 10 },
      message: { bsonType: "string", maxLength: 300 },
      digest: { bsonType: ["string", "null"], maxLength: 64 },
      institutionId: { bsonType: ["objectId", "null"] },
      role: { enum: ["student", "teacher", "admin", null] },
      count: number,
      firstAt: date,
      lastAt: date,
      alertedAt: { bsonType: ["date", "null"] },
      expiresAt: date,
    },
  ),
  auditEvents: objectSchema(
    ["institutionId", "actorId", "action", "resourceType", "resourceId", "createdAt"],
    {
      institutionId: objectId,
      actorId: objectId,
      action: string,
      resourceType: string,
      resourceId: objectId,
      before: { bsonType: ["object", "null"] },
      after: { bsonType: ["object", "null"] },
      createdAt: date,
    },
  ),
};

export type ManagedIndex = {
  collection: CollectionName;
  key: IndexSpecification;
  options?: CreateIndexesOptions;
};

export const managedIndexes: ManagedIndex[] = [
  { collection: "platformOperators", key: { userId: 1 }, options: { unique: true } },
  { collection: "institutionApplications", key: { applicantUserId: 1 }, options: { unique: true, partialFilterExpression: { status: "PENDING" } } },
  { collection: "institutionApplications", key: { institutionId: 1 }, options: { unique: true } },
  { collection: "institutionApplications", key: { status: 1, createdAt: -1 } },
  { collection: "emailOutbox", key: { status: 1, nextAttemptAt: 1, leaseUntil: 1 } },
  { collection: "emailOutbox", key: { institutionId: 1, inviteId: 1, createdAt: -1 } },
  { collection: "emailOutbox", key: { providerMessageId: 1 }, options: { unique: true, partialFilterExpression: { providerMessageId: { $type: "string" } } } },
  { collection: "emailOutbox", key: { expiresAt: 1 }, options: { expireAfterSeconds: 0 } },
  { collection: "rateLimitBuckets", key: { key: 1 }, options: { unique: true } },
  { collection: "rateLimitBuckets", key: { expiresAt: 1 }, options: { expireAfterSeconds: 0 } },
  { collection: "users", key: { firebaseUid: 1 }, options: { unique: true } },
  { collection: "users", key: { normalizedEmail: 1 }, options: { unique: true } },
  { collection: "institutions", key: { slug: 1 }, options: { unique: true } },
  { collection: "institutions", key: { registrationStatus: 1, status: 1, name: 1 } },
  { collection: "memberships", key: { institutionId: 1, userId: 1 }, options: { unique: true } },
  { collection: "memberships", key: { userId: 1, status: 1, updatedAt: -1 } },
  { collection: "memberships", key: { institutionId: 1, "studentProfile.normalizedRollNumber": 1 }, options: { unique: true, partialFilterExpression: { "studentProfile.normalizedRollNumber": { $type: "string" } } } },
  { collection: "memberships", key: { institutionId: 1, "staffProfile.normalizedEmployeeId": 1 }, options: { unique: true, partialFilterExpression: { "staffProfile.normalizedEmployeeId": { $type: "string" } } } },
  { collection: "memberships", key: { institutionId: 1, "studentProfile.normalizedEnrollmentNumber": 1 }, options: { unique: true, partialFilterExpression: { "studentProfile.normalizedEnrollmentNumber": { $type: "string" } } } },
  { collection: "staffInvites", key: { normalizedEmail: 1, status: 1 } },
  { collection: "staffInvites", key: { tokenHash: 1 }, options: { unique: true } },
  { collection: "staffInvites", key: { institutionId: 1, "studentPlacement.normalizedRollNumber": 1 }, options: { unique: true, partialFilterExpression: { status: "ACTIVE", "studentPlacement.normalizedRollNumber": { $type: "string" } } } },
  { collection: "staffInvites", key: { institutionId: 1, "staffPlacement.normalizedEmployeeId": 1 }, options: { unique: true, partialFilterExpression: { status: "ACTIVE", "staffPlacement.normalizedEmployeeId": { $type: "string" } } } },
  { collection: "staffInvites", key: { institutionId: 1, "studentPlacement.normalizedEnrollmentNumber": 1 }, options: { unique: true, partialFilterExpression: { status: "ACTIVE", "studentPlacement.normalizedEnrollmentNumber": { $type: "string" } } } },
  { collection: "staffInvites", key: { institutionId: 1, normalizedEmail: 1, status: 1 }, options: { unique: true, partialFilterExpression: { status: "ACTIVE" } } },
  { collection: "programs", key: { institutionId: 1, normalizedName: 1 }, options: { unique: true } },
  { collection: "academicTerms", key: { institutionId: 1, programId: 1, sequenceNumber: 1 }, options: { unique: true } },
  { collection: "academicTerms", key: { institutionId: 1, programId: 1, normalizedName: 1 }, options: { unique: true } },
  { collection: "batches", key: { institutionId: 1, programId: 1, startYear: 1, endYear: 1 }, options: { unique: true } },
  { collection: "batches", key: { institutionId: 1, programId: 1, activeTermId: 1 } },
  { collection: "subjects", key: { institutionId: 1, programId: 1, code: 1 }, options: { unique: true } },
  { collection: "subjects", key: { institutionId: 1, programId: 1, status: 1, name: 1 } },
  { collection: "studentEnrollments", key: { institutionId: 1, termId: 1, userId: 1 }, options: { unique: true } },
  { collection: "studentEnrollments", key: { institutionId: 1, termId: 1, batchId: 1, classId: 1, status: 1 } },
  { collection: "studentEnrollments", key: { institutionId: 1, termId: 1, batchId: 1, classId: 1, labGroupId: 1 } },
  { collection: "attendanceSessions", key: { code: 1, state: 1 }, options: { unique: true, partialFilterExpression: { state: "OPEN" } } },
  { collection: "attendanceSessions", key: { openSlotKey: 1 }, options: { unique: true, partialFilterExpression: { state: "OPEN", openSlotKey: { $type: "string" } } } },
  { collection: "attendanceSessions", key: { institutionId: 1, teacherId: 1, requestKey: 1 }, options: { unique: true, partialFilterExpression: { requestKey: { $type: "string" } } } },
  { collection: "attendanceSessions", key: { closesAt: 1 } },
  { collection: "attendanceSessions", key: { institutionId: 1, programId: 1, batchId: 1, termId: 1, classId: 1, openedAt: -1 } },
  { collection: "attendanceSessions", key: { institutionId: 1, teacherId: 1, openedAt: -1 } },
  { collection: "attendanceSessions", key: { institutionId: 1, subjectId: 1, openedAt: -1 } },
  { collection: "attendanceRecords", key: { institutionId: 1, sessionId: 1, studentId: 1 }, options: { unique: true } },
  { collection: "attendanceRecords", key: { institutionId: 1, studentId: 1, createdAt: -1 } },
  { collection: "attendanceRecords", key: { institutionId: 1, sessionId: 1, status: 1 } },
  { collection: "attendanceRecords", key: { institutionId: 1, sessionId: 1, deviceHash: 1 }, options: { partialFilterExpression: { deviceHash: { $type: "string" } } } },
  { collection: "locationEvidence", key: { expiresAt: 1 }, options: { expireAfterSeconds: 0 } },
  { collection: "locationEvidence", key: { institutionId: 1, sessionId: 1 } },
  { collection: "auditEvents", key: { institutionId: 1, resourceType: 1, resourceId: 1, createdAt: -1 } },
  { collection: "userDevices", key: { userId: 1, deviceHash: 1 }, options: { unique: true } },
  { collection: "userDevices", key: { institutionId: 1, userId: 1 } },
  // One phone's push subscription belongs to one account (the last to turn notifications on there).
  { collection: "userDevices", key: { "push.endpoint": 1 }, options: { unique: true, partialFilterExpression: { "push.endpoint": { $type: "string" } } } },
  // Likewise one app install's push token belongs to one account.
  { collection: "userDevices", key: { "nativePush.token": 1 }, options: { unique: true, partialFilterExpression: { "nativePush.token": { $type: "string" } } } },
  // Devices not seen for 180 days are deleted.
  { collection: "userDevices", key: { lastSeenAt: 1 }, options: { expireAfterSeconds: 180 * 24 * 60 * 60 } },
  { collection: "regularizationRequests", key: { institutionId: 1, recordId: 1 }, options: { unique: true, partialFilterExpression: { status: "PENDING" } } },
  { collection: "regularizationRequests", key: { institutionId: 1, recordId: 1, attempt: 1 }, options: { unique: true } },
  { collection: "regularizationRequests", key: { institutionId: 1, teacherId: 1, status: 1, createdAt: -1 } },
  { collection: "regularizationRequests", key: { institutionId: 1, studentId: 1, createdAt: -1 } },
  { collection: "regularizationRequests", key: { institutionId: 1, groupId: 1 } },
  { collection: "userMilestones", key: { institutionId: 1, userId: 1 }, options: { unique: true } },
  { collection: "creditWaitlist", key: { userId: 1 }, options: { unique: true } },
  // One waiting request per student per field; the admin list reads pending requests per college, newest first.
  { collection: "profileCorrections", key: { institutionId: 1, userId: 1, field: 1 }, options: { unique: true, partialFilterExpression: { status: "PENDING" } } },
  { collection: "profileCorrections", key: { institutionId: 1, status: 1, createdAt: -1 } },
  { collection: "profileCorrections", key: { userId: 1, createdAt: -1 } },
  { collection: "creditWaitlist", key: { institutionId: 1, status: 1 } },
  { collection: "funnelCounters", key: { institutionId: 1, day: 1, event: 1, reason: 1, role: 1 }, options: { unique: true } },
  { collection: "funnelCounters", key: { expiresAt: 1 }, options: { expireAfterSeconds: 0 } },
  { collection: "errorEvents", key: { signature: 1, day: 1 }, options: { unique: true } },
  { collection: "errorEvents", key: { lastAt: -1 } },
  { collection: "errorEvents", key: { expiresAt: 1 }, options: { expireAfterSeconds: 0 } },
];

export const obsoleteIndexes: Partial<Record<CollectionName, string[]>> = {
  batches: ["institutionId_1_programId_1_label_1"],
  subjects: ["institutionId_1_code_1"],
  attendanceSessions: ["institutionId_1_offeringId_1_openedAt_-1"],
  studentEnrollments: ["institutionId_1_termId_1_sectionId_1_status_1"],
};

export const schemaCollectionNames = collectionNames;
