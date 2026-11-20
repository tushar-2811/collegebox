export type UserRole = "student" | "teacher" | "admin";

export type AttendanceStatus =
  | "NOT_MARKED"
  | "PRESENT_VERIFIED"
  | "PRESENT_UNVERIFIED"
  | "PRESENT_MANUAL"
  | "ABSENT";

export type VerificationReason =
  | "WITHIN_THRESHOLD"
  | "OUTSIDE_THRESHOLD"
  | "TEACHER_ACCURACY_LOW"
  | "STUDENT_ACCURACY_LOW"
  | "TEACHER_LOCATION_UNAVAILABLE"
  | "STUDENT_LOCATION_UNAVAILABLE"
  | "MANUAL_DEVICE_FAILURE"
  | "MANUAL_CONNECTIVITY_FAILURE"
  | "MANUAL_ACCESSIBILITY_NEED"
  | "MANUAL_OTHER"
  // Another student already checked in from the same phone in this session.
  | "SHARED_DEVICE"
  // The location looked faked (a fake-GPS app): too precise, frozen, jumping, or impossibly far from the last check-in.
  | "LOCATION_SUSPICIOUS"
  // Checked in from the mobile app by hearing the teacher's phone's rotating Bluetooth broadcast.
  | "BLUETOOTH_VERIFIED";

export type GeoPoint = {
  latitude: number;
  longitude: number;
  accuracyMetres: number;
  capturedAt: string;
};

export type StudentRecord = {
  id: string;
  name: string;
  rollNumber: string;
  avatar: string;
  status: AttendanceStatus;
  checkedInAt?: string;
  distanceMetres?: number;
  reason?: VerificationReason;
};

export type ClassSummary = {
  id: string;
  code: string;
  name: string;
  teacher: string;
  present: number;
  absent: number;
  unverified: number;
  accent: "berry" | "indigo" | "mint" | "sun";
};

export type AttendanceSession = {
  id: string;
  program: string;
  batch: string;
  term: string;
  domain: string;
  className: string;
  classCode: string;
  teacher: string;
  code: string;
  openedAt: string;
  closesAt: string;
  state: "OPEN" | "CLOSED";
};
