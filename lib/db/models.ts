import type { Collection, Db, Document, ObjectId } from "mongodb";
import type { AttendanceStatus, UserRole } from "@/lib/domain/types";

export type RecordStatus = "ACTIVE" | "INACTIVE";
export type MembershipStatus = "INVITED" | "PENDING" | "APPROVED" | "REJECTED" | "DEACTIVATED";
export type Gender = "male" | "female" | "non-binary" | "self-described" | "prefer-not";

export type StudentProfile = {
  fullName: string;
  dateOfBirth: Date;
  gender: Gender | null;
  rollNumber: string;
  normalizedRollNumber: string;
  // University enrollment number from the admin's roster; absent on profiles created before rosters asked for it.
  enrollmentNumber?: string;
  normalizedEnrollmentNumber?: string;
  programId: ObjectId;
  batchId: ObjectId;
  domainId: ObjectId;
  classId: ObjectId;
  termId: ObjectId;
  // Lab group for the current semester; unset until the administrator assigns one.
  labGroupId?: ObjectId | null;
};

export type StaffProfile = {
  fullName: string;
  designation: string;
  employeeId: string | null;
  // Lowercased employee ID, unique per college; absent on profiles saved before it was indexed.
  normalizedEmployeeId?: string;
  phoneNumber: string | null;
};

// Teacher details from the administrator's staff sheet, prefilled at staff onboarding.
export type StaffPlacement = {
  fullName: string;
  designation: string;
  employeeId: string;
  normalizedEmployeeId: string;
  phoneNumber: string;
};

export type LabGroup = { _id: ObjectId; name: string; code: string };

export type ProgramClass = {
  _id: ObjectId;
  name: string;
  normalizedName: string;
  code: string;
  // Labs are held in groups (e.g. G1/G2/G3) because lab seating holds only part of the class.
  labGroups?: LabGroup[];
};

export type ProgramDomain = {
  _id: ObjectId;
  name: string;
  normalizedName: string;
  code: string;
  classes: ProgramClass[];
};

export type UserDocument = {
  firebaseUid: string;
  email: string;
  normalizedEmail: string;
  displayName: string;
  avatarUrl?: string | null;
  activeInstitutionId?: ObjectId | null;
  status: "ACTIVE" | "DEACTIVATED";
  createdAt: Date;
  updatedAt: Date;
  lastLoginAt: Date;
};

export type InstitutionDocument = {
  name: string;
  slug: string;
  timezone: string;
  registrationStatus: "PENDING" | "APPROVED" | "REJECTED";
  // The college's attendance minimum (percent); students below it are warned. Missing means 75.
  minimumAttendancePercent?: number;
  status: RecordStatus;
  createdByUserId?: ObjectId;
  createdAt: Date;
  updatedAt: Date;
};

export type MembershipDocument = {
  institutionId: ObjectId;
  userId: ObjectId;
  role: UserRole;
  status: MembershipStatus;
  studentProfile?: StudentProfile;
  staffProfile?: StaffProfile;
  studentInviteId?: ObjectId;
  createdAt: Date;
  updatedAt: Date;
};

export type StaffInviteDocument = {
  institutionId: ObjectId;
  normalizedEmail: string | null;
  tokenHash: string;
  role: UserRole;
  studentPlacement?: StudentPlacement;
  staffPlacement?: StaffPlacement;
  deliveryVersion?: number;
  status: "ACTIVE" | "ACCEPTED" | "REVOKED";
  createdByUserId?: ObjectId;
  expiresAt: Date;
  acceptedAt?: Date;
  acceptedByUserId?: ObjectId;
  // When the link was first opened (the funnel's "opened the invitation").
  openedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
};

export type StudentPlacement = {
  fullName: string;
  rollNumber: string;
  normalizedRollNumber: string;
  enrollmentNumber?: string;
  normalizedEnrollmentNumber?: string;
  programId: ObjectId;
  batchId: ObjectId;
  termId: ObjectId;
  domainId: ObjectId;
  classId: ObjectId;
  labGroupId?: ObjectId | null;
};

export type EmailOutboxDocument = {
  institutionId: ObjectId;
  recipient: string;
  kind: "INVITATION" | "MEMBERSHIP_UPDATE" | "APPLICATION_UPDATE";
  status: "QUEUED" | "PROCESSING" | "SENT" | "DELIVERED" | "BOUNCED" | "FAILED" | "CANCELLED";
  attempts: number;
  encryptedPayload?: EncryptedLocation;
  payloadExpiresAt: Date;
  nextAttemptAt: Date;
  leaseUntil?: Date;
  inviteId?: ObjectId;
  inviteVersion?: number;
  providerMessageId?: string;
  lastError?: string | null;
  deliveryEventAt?: Date;
  createdAt: Date;
  updatedAt: Date;
  expiresAt: Date;
};

export type InstitutionApplicationDocument = {
  institutionId: ObjectId;
  applicantUserId: ObjectId;
  applicantEmail: string;
  collegeName: string;
  website: string;
  contactName: string;
  contactPhone: string;
  address: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  reviewReason?: string;
  reviewedBy?: ObjectId;
  reviewedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
};

export type PlatformOperatorDocument = {
  userId: ObjectId;
  status: "ACTIVE" | "DEACTIVATED";
  createdAt: Date;
  updatedAt: Date;
};

export type ProgramDocument = {
  institutionId: ObjectId;
  name: string;
  normalizedName: string;
  code?: string | null;
  durationYears: number;
  domains: ProgramDomain[];
  status: RecordStatus;
  createdAt: Date;
  updatedAt: Date;
};

export type AcademicTermDocument = {
  institutionId: ObjectId;
  programId: ObjectId;
  sequenceNumber: number;
  name: string;
  normalizedName: string;
  status: RecordStatus;
  createdAt: Date;
  updatedAt: Date;
};

export type BatchDocument = {
  institutionId: ObjectId;
  programId: ObjectId;
  label: string;
  startYear: number;
  endYear: number;
  activeTermId: ObjectId;
  status: RecordStatus;
  createdAt: Date;
  updatedAt: Date;
};

export type SubjectDocument = {
  institutionId: ObjectId;
  programId: ObjectId;
  code: string;
  name: string;
  status: RecordStatus;
  createdAt: Date;
  updatedAt: Date;
};

export type StudentEnrollmentDocument = {
  institutionId: ObjectId;
  programId: ObjectId;
  termId: ObjectId;
  batchId: ObjectId;
  domainId: ObjectId;
  classId: ObjectId;
  userId: ObjectId;
  status: MembershipStatus;
  labGroupId?: ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
};

export type SessionType = "LECTURE" | "LAB";

export type AttendanceSessionDocument = {
  institutionId: ObjectId;
  programId: ObjectId;
  programName: string;
  batchId: ObjectId;
  batchLabel: string;
  termId: ObjectId;
  termName: string;
  domainId: ObjectId;
  domainName: string;
  classId: ObjectId;
  className: string;
  classCode: string;
  // Required for new sessions; absent on sessions created before subjects were recorded.
  subjectId?: ObjectId;
  subjectName?: string;
  subjectCode?: string;
  // Missing on sessions created before lectures and labs were distinguished: read as LECTURE.
  sessionType?: SessionType;
  // Set for labs held for one lab group; absent for lectures and whole-class labs.
  labGroupId?: ObjectId | null;
  labGroupName?: string | null;
  teacherId: ObjectId;
  teacherName: string;
  teacherLocationEvidenceId: ObjectId | null;
  locationMode?: "GPS" | "MANUAL" | "BLUETOOTH";
  // Bluetooth sessions: the key the teacher's phone derives its rotating broadcast from (lib/domain/bluetooth-proximity).
  bluetoothKey?: { algorithm?: "AES-256-GCM"; keyVersion?: number; ciphertext: string; iv: string; tag: string };
  manualReason?: string | null;
  requestKey?: string;
  openSlotKey?: string;
  code: string;
  state: "OPEN" | "CLOSED" | "CANCELLED";
  durationMinutes: number;
  openedAt: Date;
  closesAt: Date;
  closedAt?: Date;
  // When true, students must type the six-digit code; otherwise the "Class is live" card checks them in directly.
  requireCode?: boolean;
  createdAt: Date;
  updatedAt: Date;
};

export type AttendanceRecordDocument = {
  institutionId: ObjectId;
  sessionId: ObjectId;
  studentId: ObjectId;
  enrollmentId: ObjectId;
  studentName?: string;
  rollNumber?: string;
  status: AttendanceStatus;
  reason?: string | null;
  distanceMetres?: number | null;
  checkedInAt?: Date;
  reviewedBy?: ObjectId;
  reviewedAt?: Date;
  regularizedAt?: Date;
  // Who regularized it: the student's approved request, or the teacher directly.
  regularizedBy?: "STUDENT_REQUEST" | "TEACHER";
  // Keyed hash of the device token used to check in (proxy detection); never the raw token.
  deviceHash?: string;
  createdAt: Date;
  updatedAt: Date;
};

export type RegularizationStatus = "PENDING" | "APPROVED" | "REJECTED" | "CLOSED";

export type RegularizationRequestDocument = {
  institutionId: ObjectId;
  recordId: ObjectId;
  sessionId: ObjectId;
  studentId: ObjectId;
  teacherId: ObjectId;
  termId: ObjectId;
  attempt: number;
  reason: string;
  // Records submitted together in one subject-wise request share a groupId.
  groupId?: ObjectId;
  subjectId?: ObjectId | null;
  sessionType?: SessionType;
  status: RegularizationStatus;
  decidedBy?: ObjectId;
  decidedAt?: Date;
  decisionNote?: string | null;
  createdAt: Date;
  updatedAt: Date;
};

export type EncryptedLocation = {
  algorithm: "AES-256-GCM";
  keyVersion: number;
  ciphertext: string;
  iv: string;
  tag: string;
};

export type LocationEvidenceDocument = {
  institutionId: ObjectId;
  sessionId: ObjectId;
  attendanceRecordId?: ObjectId;
  actorId: ObjectId;
  evidenceType: "TEACHER_ANCHOR" | "STUDENT_CHECK_IN";
  encryptedLocation: EncryptedLocation;
  accuracyMetres: number;
  createdAt: Date;
  expiresAt: Date;
};

export type AuditEventDocument = {
  institutionId: ObjectId;
  actorId: ObjectId;
  action: string;
  resourceType: string;
  resourceId: ObjectId;
  before?: Document | null;
  after?: Document | null;
  createdAt: Date;
};

export type RateLimitBucketDocument = {
  key: string;
  hits: number;
  expiresAt: Date;
};

// Coarse facts about each browser a person uses CollegeBox on (keyed by the hash of the anonymous device cookie), so
// notifications and instructions can fit Android and iPhone, plus the web-push subscription when they allowed it.
// The full browser identification string is never stored.
export type DevicePlatform = "android" | "ios" | "desktop" | "other";
export type DeviceBrowser = "chrome" | "safari" | "samsung" | "edge" | "firefox" | "other";
export type NotificationPermissionState = "granted" | "denied" | "default" | "unsupported";
export type UserDeviceDocument = {
  institutionId: ObjectId;
  userId: ObjectId;
  role: UserRole;
  deviceHash: string;
  platform: DevicePlatform;
  browser: DeviceBrowser;
  // Major.minor, e.g. "17.4" on iPhone (web push needs 16.4+) or "14" on Android; null when unknown.
  osVersion: string | null;
  // Opened from the home-screen icon (needed for notifications on iPhone).
  installed: boolean;
  notificationPermission: NotificationPermissionState;
  push?: { endpoint: string; p256dh: string; auth: string } | null;
  // The CollegeBox mobile app's Expo push token, when its notifications are on.
  nativePush?: { provider: "expo"; token: string } | null;
  lastSeenAt: Date;
  createdAt: Date;
  updatedAt: Date;
};

// A server or browser error, grouped by where it happened and what it said, one document per kind of error per day
// (count goes up for repeats). Kept 30 days. Messages are trimmed and email addresses removed before saving.
export type ErrorEventDocument = {
  signature: string;
  day: string;
  source: "server" | "api" | "browser";
  route: string;
  method?: string | null;
  message: string;
  digest?: string | null;
  // The college of the signed-in person, when known (browser errors).
  institutionId?: ObjectId | null;
  role?: "student" | "teacher" | "admin" | null;
  count: number;
  firstAt: Date;
  lastAt: Date;
  alertedAt?: Date | null;
  expiresAt: Date;
};

// The first time each person reached a step that only their phone knows about (the setup screen, permissions, the
// install prompt), for the operator's funnel. One document per person and college; it never grows.
export const MILESTONES = ["setupShown", "setupDone", "locationAllowed", "notificationsAllowed", "installPromptShown", "installAccepted"] as const;
export type Milestone = (typeof MILESTONES)[number];
export type UserMilestoneDocument = {
  institutionId: ObjectId;
  userId: ObjectId;
  role: UserRole;
  steps: Partial<Record<Milestone, Date>>;
  createdAt: Date;
  updatedAt: Date;
};

// How often something went wrong or was declined (a failed check-in and why, a refused permission, an unusable
// invitation link), one document per college, day, event, reason and role, with a count. Kept 120 days.
export type FunnelCounterDocument = {
  institutionId: ObjectId | null;
  day: string;
  event: string;
  reason: string | null;
  role: UserRole | null;
  count: number;
  lastAt: Date;
  expiresAt: Date;
};

// Students who asked to hear about a first credit line. Interest only: no application, no checks. The consent
// wording they agreed to is kept with the version, and leaving keeps the row (status LEFT) so the history stays.
export type CreditWaitlistDocument = {
  institutionId: ObjectId;
  userId: ObjectId;
  status: "JOINED" | "LEFT";
  consentVersion: string;
  consentText: string;
  joinedAt: Date;
  leftAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

// A student's request to correct a detail their college holds (name, roll number, class...). Admins approve
// (applied at once for name, roll and enrollment numbers; marked done for the rest) or decline with a note.
export type ProfileCorrectionDocument = {
  institutionId: ObjectId;
  userId: ObjectId;
  membershipId: ObjectId;
  field: "fullName" | "rollNumber" | "enrollmentNumber" | "class" | "course" | "semester" | "other";
  currentValue: string | null;
  requestedValue: string;
  note: string | null;
  status: "PENDING" | "APPLIED" | "RESOLVED" | "DECLINED";
  decidedBy: ObjectId | null;
  decidedAt: Date | null;
  adminNote: string | null;
  createdAt: Date;
  updatedAt: Date;
};

export const collectionNames = [
  "users",
  "institutions",
  "memberships",
  "staffInvites",
  "programs",
  "academicTerms",
  "batches",
  "subjects",
  "studentEnrollments",
  "attendanceSessions",
  "attendanceRecords",
  "locationEvidence",
  "auditEvents",
  "rateLimitBuckets",
  "emailOutbox",
  "institutionApplications",
  "platformOperators",
  "regularizationRequests",
  "userDevices",
  "errorEvents",
  "userMilestones",
  "funnelCounters",
  "creditWaitlist",
  "profileCorrections",
] as const;

export type CollectionName = (typeof collectionNames)[number];

export type CollegeBoxCollections = {
  users: Collection<UserDocument>;
  institutions: Collection<InstitutionDocument>;
  memberships: Collection<MembershipDocument>;
  staffInvites: Collection<StaffInviteDocument>;
  programs: Collection<ProgramDocument>;
  academicTerms: Collection<AcademicTermDocument>;
  batches: Collection<BatchDocument>;
  subjects: Collection<SubjectDocument>;
  studentEnrollments: Collection<StudentEnrollmentDocument>;
  attendanceSessions: Collection<AttendanceSessionDocument>;
  attendanceRecords: Collection<AttendanceRecordDocument>;
  locationEvidence: Collection<LocationEvidenceDocument>;
  auditEvents: Collection<AuditEventDocument>;
  rateLimitBuckets: Collection<RateLimitBucketDocument>;
  emailOutbox: Collection<EmailOutboxDocument>;
  institutionApplications: Collection<InstitutionApplicationDocument>;
  platformOperators: Collection<PlatformOperatorDocument>;
  regularizationRequests: Collection<RegularizationRequestDocument>;
  userDevices: Collection<UserDeviceDocument>;
  errorEvents: Collection<ErrorEventDocument>;
  userMilestones: Collection<UserMilestoneDocument>;
  funnelCounters: Collection<FunnelCounterDocument>;
  creditWaitlist: Collection<CreditWaitlistDocument>;
  profileCorrections: Collection<ProfileCorrectionDocument>;
};

export function collections(database: Db): CollegeBoxCollections {
  return {
    users: database.collection<UserDocument>("users"),
    institutions: database.collection<InstitutionDocument>("institutions"),
    memberships: database.collection<MembershipDocument>("memberships"),
    staffInvites: database.collection<StaffInviteDocument>("staffInvites"),
    programs: database.collection<ProgramDocument>("programs"),
    academicTerms: database.collection<AcademicTermDocument>("academicTerms"),
    batches: database.collection<BatchDocument>("batches"),
    subjects: database.collection<SubjectDocument>("subjects"),
    studentEnrollments: database.collection<StudentEnrollmentDocument>("studentEnrollments"),
    attendanceSessions: database.collection<AttendanceSessionDocument>("attendanceSessions"),
    attendanceRecords: database.collection<AttendanceRecordDocument>("attendanceRecords"),
    locationEvidence: database.collection<LocationEvidenceDocument>("locationEvidence"),
    auditEvents: database.collection<AuditEventDocument>("auditEvents"),
    rateLimitBuckets: database.collection<RateLimitBucketDocument>("rateLimitBuckets"),
    emailOutbox: database.collection<EmailOutboxDocument>("emailOutbox"),
    institutionApplications: database.collection<InstitutionApplicationDocument>("institutionApplications"),
    platformOperators: database.collection<PlatformOperatorDocument>("platformOperators"),
    regularizationRequests: database.collection<RegularizationRequestDocument>("regularizationRequests"),
    userDevices: database.collection<UserDeviceDocument>("userDevices"),
    errorEvents: database.collection<ErrorEventDocument>("errorEvents"),
    userMilestones: database.collection<UserMilestoneDocument>("userMilestones"),
    funnelCounters: database.collection<FunnelCounterDocument>("funnelCounters"),
    creditWaitlist: database.collection<CreditWaitlistDocument>("creditWaitlist"),
    profileCorrections: database.collection<ProfileCorrectionDocument>("profileCorrections"),
  };
}
