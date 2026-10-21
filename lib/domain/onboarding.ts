import type { MembershipStatus } from "@/lib/db/models";
import type { UserRole } from "@/lib/domain/types";

export type OnboardingState = {
  role: UserRole;
  onboardingComplete: boolean;
  membershipStatus?: MembershipStatus | null;
  activeInstitutionId?: string | null;
  studentInviteId?: string | null;
  isPlatformOperator?: boolean;
};

export function onboardingDestination(user: OnboardingState) {
  if (user.onboardingComplete) return `/${user.role}`;
  if (!user.membershipStatus) return user.isPlatformOperator ? "/platform" : "/get-started";
  if (user.role === "student" && user.studentInviteId && user.activeInstitutionId) return "/onboarding/invited-student";
  return user.role === "student" ? "/onboarding" : "/staff-onboarding";
}