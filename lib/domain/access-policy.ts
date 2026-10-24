import type { MembershipStatus } from "@/lib/db/models";
import type { UserRole } from "@/lib/domain/types";

export function membershipTransition(status: MembershipStatus, action: string): MembershipStatus | null {
  if (status === "PENDING" && action === "approve") return "APPROVED";
  if (status === "PENDING" && action === "reject") return "REJECTED";
  if (status === "APPROVED" && action === "deactivate") return "DEACTIVATED";
  if ((status === "DEACTIVATED" || status === "REJECTED") && action === "reactivate") return "APPROVED";
  return null;
}

export function canSelfEnroll(status: MembershipStatus | null | undefined) {
  return status == null;
}

// Teachers may change (regularize) records of their own sessions for the whole current semester:
// the session's semester must still be the batch's active semester. Administrators may change any record.
export function canReviewAttendance(role: UserRole, sessionTeacherId: string, userId: string, sessionTermId: string, currentTermId: string | null) {
  if (role === "admin") return true;
  return role === "teacher" && sessionTeacherId === userId && currentTermId !== null && sessionTermId === currentTermId;
}