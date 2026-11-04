import type { AttendanceStatus } from "@/lib/domain/types";

// One plain sentence under each class in History saying why it has the status it has, from the check-in result or
// the teacher's action. Teacher-written reasons are quoted; the system's own codes become words.

export type StatusFacts = {
  status: AttendanceStatus;
  reason: string | null;
  distanceMetres?: number | null;
  manual?: boolean;
  regularizedBy?: "TEACHER" | "STUDENT_REQUEST" | null;
  regularization?: { status: string } | null;
};

const SYSTEM_TEXT = new Set(["Confirmed by teacher in class.", "Marked absent by teacher in class.", "Closed by a direct attendance review."]);
// Free text the teacher typed (not a code, not one of our own defaults), worth showing to the student.
function teacherWords(reason: string | null) {
  if (!reason || /^[A-Z_]+$/.test(reason) || SYSTEM_TEXT.has(reason) || /^Regularized( by teacher)?:/.test(reason)) return null;
  return reason.length > 120 ? `${reason.slice(0, 117)}…` : reason;
}

export function explainStatus(facts: StatusFacts): string | null {
  const { status, reason } = facts;
  if (status === "NOT_MARKED") return facts.manual ? "Your teacher is marking attendance for this class." : "Attendance is still open for this class.";
  if (status === "PRESENT_VERIFIED") return null; // "Verified present" already says it.
  if (status === "PRESENT_MANUAL") {
    if (facts.regularizedBy === "STUDENT_REQUEST") return "Your regularization request was approved.";
    if (facts.regularizedBy === "TEACHER") return "Your teacher marked you present after class.";
    if (facts.manual) return "Your teacher marked you present in class.";
    const words = teacherWords(reason);
    return words ? `Your teacher confirmed you were present: “${words}”` : "Your teacher confirmed you were present.";
  }
  if (status === "PRESENT_UNVERIFIED") {
    const wait = "Your teacher will confirm it; until then it counts as absent.";
    if (reason === "OUTSIDE_THRESHOLD" && facts.distanceMetres != null) return `Your phone was about ${Math.round(facts.distanceMetres)} m from the classroom. ${wait}`;
    if (reason === "OUTSIDE_THRESHOLD") return `Your phone seemed to be outside the classroom. ${wait}`;
    if (reason === "STUDENT_ACCURACY_LOW") return `Your phone's location wasn't precise enough to check. ${wait}`;
    if (reason === "STUDENT_LOCATION_UNAVAILABLE") return `You checked in without sharing your location. ${wait}`;
    if (reason === "TEACHER_ACCURACY_LOW" || reason === "TEACHER_LOCATION_UNAVAILABLE") return `The classroom location wasn't precise enough to check anyone automatically. ${wait}`;
    if (reason === "SHARED_DEVICE") return `Another student checked in on the same phone. ${wait}`;
    if (reason === "LOCATION_SUSPICIOUS") return `Your phone's location looked like it came from a location-changing app. ${wait}`;
    return wait;
  }
  // ABSENT
  if (facts.regularization?.status === "PENDING") return "You asked for this to be regularized; your teacher hasn't decided yet.";
  if (facts.regularization?.status === "REJECTED") return null; // The teacher's note is shown instead.
  if (reason === "NO_CHECK_IN") return facts.manual ? "Your teacher didn't mark you present in this class." : "You didn't check in before attendance closed.";
  const words = teacherWords(reason);
  return words ? `Your teacher marked you absent: “${words}”` : "Your teacher marked you absent.";
}
