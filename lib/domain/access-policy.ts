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

export function canReviewAttendance(role: UserRole, teacherId: string, userId: string, closesAt: Date, closedAt?: Date, now = new Date()) {
  return role === "admin" || (role === "teacher" && teacherId === userId && now.getTime() <= (closedAt ?? closesAt).getTime() + 7 * 24 * 60 * 60_000);
}