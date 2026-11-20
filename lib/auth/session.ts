import "server-only";

import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { isInvitedOrMember, NotInvitedError } from "@/lib/auth/access";
import type { DecodedIdToken } from "firebase-admin/auth";
import { MongoServerError, type Db, type WithId } from "mongodb";
import { getDatabase } from "@/lib/db/mongodb";
import { collections, type MembershipStatus, type UserDocument } from "@/lib/db/models";
import type { UserRole } from "@/lib/domain/types";
import { getFirebaseAdminAuth } from "@/lib/firebase/admin";
import { acceptStaffInvite } from "@/lib/auth/staff-invites";
import { onboardingDestination, type OnboardingState } from "@/lib/domain/onboarding";

export const SESSION_COOKIE = "collegebox_session";
// Firebase session cookies can last at most 14 days.
export const SESSION_MAX_AGE_SECONDS = 14 * 24 * 60 * 60;

export type AppUser = {
  id: string;
  firebaseUid: string;
  email: string;
  name: string;
  avatarUrl: string | null;
  role: UserRole;
  onboardingComplete: boolean;
  activeInstitutionId: string | null;
  membershipStatus: MembershipStatus | null;
  authenticatedAt?: number;
  studentInviteId?: string | null;
  isPlatformOperator?: boolean;
};

async function toAppUser(database: Db, user: WithId<UserDocument>, authenticatedAt?: number): Promise<AppUser> {
  const { memberships, institutions, users, platformOperators } = collections(database);
  const operator = await platformOperators.findOne({ userId: user._id, status: "ACTIVE" });
  const candidates = await memberships.find({ userId: user._id }).sort({ updatedAt: -1 }).toArray();
  const activeInstitutions = candidates.length ? await institutions.find({ _id: { $in: candidates.map((candidate) => candidate.institutionId) }, status: "ACTIVE", registrationStatus: "APPROVED" }, { projection: { _id: 1 } }).toArray() : [];
  const activeIds = new Set(activeInstitutions.map((institution) => institution._id.toString()));
  const approved = candidates.filter((candidate) => candidate.status === "APPROVED" && activeIds.has(candidate.institutionId.toString()));
  const membership = approved.find((candidate) => candidate.institutionId.equals(user.activeInstitutionId ?? "")) ?? approved[0] ?? candidates.find((candidate) => candidate.institutionId.equals(user.activeInstitutionId ?? "")) ?? candidates[0];
  const usable = Boolean(membership && membership.status === "APPROVED" && activeIds.has(membership.institutionId.toString()));

  if (membership && usable && user.activeInstitutionId?.toString() !== membership.institutionId.toString()) {
    await users.updateOne({ _id: user._id }, { $set: { activeInstitutionId: membership.institutionId, updatedAt: new Date() } });
  }

  const role = membership?.role ?? "student";
  return {
    id: user._id.toString(),
    firebaseUid: user.firebaseUid,
    email: user.email,
    name: user.displayName,
    avatarUrl: user.avatarUrl ?? null,
    role,
    onboardingComplete: Boolean(usable && membership && (role === "student" ? membership.studentProfile : membership.staffProfile)),
    activeInstitutionId: usable ? membership!.institutionId.toString() : null,
    membershipStatus: membership ? (activeIds.has(membership.institutionId.toString()) ? membership.status : "DEACTIVATED") : null,
    authenticatedAt,
    studentInviteId: membership?.studentInviteId?.toString() ?? null,
    isPlatformOperator: Boolean(operator),
  };
}

export async function upsertUserFromFirebase(decoded: DecodedIdToken, inviteToken?: string) {
  if (!decoded.email || !decoded.email_verified) {
    throw new Error("A verified Google email is required.");
  }

  const database = await getDatabase();
  const { users } = collections(database);
  const normalizedEmail = decoded.email.trim().toLowerCase();
  // Refuse uninvited accounts before creating any user record for them.
  if (!await isInvitedOrMember(database, { firebaseUid: decoded.uid, normalizedEmail, inviteToken })) throw new NotInvitedError();
  const now = new Date();
  const identityFilter = { $or: [{ firebaseUid: decoded.uid }, { normalizedEmail }] };
  const identityUpdate = {
    $set: {
      firebaseUid: decoded.uid,
      email: decoded.email,
      normalizedEmail,
      avatarUrl: decoded.picture ?? null,
      lastLoginAt: now,
      updatedAt: now,
    },
    $setOnInsert: {
      displayName: decoded.name || decoded.email.split("@")[0],
      activeInstitutionId: null,
      status: "ACTIVE" as const,
      createdAt: now,
    },
  };

  let storedUser: WithId<UserDocument> | null;
  try {
    storedUser = await users.findOneAndUpdate(identityFilter, identityUpdate, { upsert: true, returnDocument: "after" });
  } catch (error) {
    if (!(error instanceof MongoServerError) || error.code !== 11000) throw error;
    storedUser = await users.findOneAndUpdate(identityFilter, identityUpdate, { returnDocument: "after" });
  }
  if (!storedUser || storedUser.status !== "ACTIVE") throw new Error("This CollegeBox account is not active.");
  const authenticatedUser = storedUser;

  if (inviteToken) {
    const accepted = await acceptStaffInvite({ database, token: inviteToken, userId: authenticatedUser._id, email: decoded.email });
    storedUser = { ...storedUser, activeInstitutionId: accepted.invite.institutionId, updatedAt: now };
  }

  return toAppUser(database, storedUser, decoded.auth_time * 1000);
}

// The CollegeBox mobile app sends the signed-in user's Firebase ID token as "Authorization: Bearer <token>" instead of
// the web's session cookie. Firebase refreshes the token hourly on the phone; it's checked for revocation like the cookie.
export function bearerToken(value: string | null) {
  const match = value?.match(/^Bearer\s+([A-Za-z0-9._-]{20,4096})$/);
  return match ? match[1] : null;
}

export const getCurrentUser = cache(async (): Promise<AppUser | null> => {
  const idToken = bearerToken((await headers()).get("authorization"));
  const sessionCookie = idToken ? null : (await cookies()).get(SESSION_COOKIE)?.value;
  if (!idToken && !sessionCookie) return null;

  try {
    const auth = getFirebaseAdminAuth();
    const decoded = idToken ? await auth.verifyIdToken(idToken, true) : await auth.verifySessionCookie(sessionCookie!, true);
    const database = await getDatabase();
    const user = await collections(database).users.findOne({
      firebaseUid: decoded.uid,
      status: "ACTIVE",
    });
    return user ? await toAppUser(database, user, decoded.auth_time * 1000) : null;
  } catch {
    return null;
  }
});

export async function requireUser() {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in");
  return user;
}

export async function requireOnboardedUser() {
  const user = await requireUser();
  if (!user.onboardingComplete) redirect(onboardingDestination(user));
  return user;
}

export async function requireRole(role: UserRole) {
  const user = await requireOnboardedUser();
  if (user.role !== role) redirect(`/${user.role}`);
  return user;
}

export function dashboardFor(user: OnboardingState) {
  return onboardingDestination(user);
}
