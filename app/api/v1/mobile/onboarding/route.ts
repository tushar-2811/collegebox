import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { dashboardFor, getCurrentUser } from "@/lib/auth/session";
import { StaffInviteError, validateStudentPlacement } from "@/lib/auth/staff-invites";
import { getDatabase } from "@/lib/db/mongodb";
import { collections } from "@/lib/db/models";
import { acceptedStaffPlacement } from "@/lib/data/staff-placement";
import { noStore } from "@/lib/mobile/api";
import { withApiGuard } from "@/lib/security/api-guard";

// Where a signed-in user who hasn't finished joining stands, so the app can show the same screens as the website's
// /onboarding, /onboarding/invited-student and /staff-onboarding. Completing goes through the same
// POST /api/v1/student-onboarding and POST /api/v1/staff-onboarding.
async function onboarding() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  if (user.onboardingComplete) return NextResponse.json({ state: "done", redirectTo: dashboardFor(user) }, noStore);
  const database = await getDatabase();
  const data = collections(database);

  if (user.role === "student") {
    if (user.studentInviteId && user.activeInstitutionId) {
      const institutionId = new ObjectId(user.activeInstitutionId);
      const [invite, institution] = await Promise.all([
        data.staffInvites.findOne({ _id: new ObjectId(user.studentInviteId), institutionId, status: "ACCEPTED", role: "student", acceptedByUserId: new ObjectId(user.id) }),
        data.institutions.findOne({ _id: institutionId, status: "ACTIVE", registrationStatus: "APPROVED" }),
      ]);
      if (!invite?.studentPlacement || !institution) return NextResponse.json({ state: "invite_unavailable" }, noStore);
      try {
        const catalog = await validateStudentPlacement(database, institutionId, invite.studentPlacement);
        const placement = invite.studentPlacement;
        return NextResponse.json({
          state: "student_profile",
          details: {
            name: placement.fullName, email: user.email, roll: placement.rollNumber, enrollment: placement.enrollmentNumber ?? null,
            labGroup: catalog.classOption.labGroups?.find((group) => placement.labGroupId && group._id.equals(placement.labGroupId))?.name ?? null,
            college: institution.name, program: catalog.program.name, batch: catalog.batch.label, term: catalog.term.name, domain: catalog.domain.name, className: catalog.classOption.name,
          },
        }, noStore);
      } catch (error) {
        if (error instanceof StaffInviteError) return NextResponse.json({ state: "placement_review", message: error.message }, noStore);
        throw error;
      }
    }
    if (!user.membershipStatus) return NextResponse.json({ state: "not_invited", email: user.email }, noStore);
    return NextResponse.json({ state: user.membershipStatus === "PENDING" ? "pending" : "paused" }, noStore);
  }

  if (user.role !== "teacher") return NextResponse.json({ state: "web_only" }, noStore);
  if (!user.activeInstitutionId) return NextResponse.json({ state: "paused" }, noStore);
  const institution = await data.institutions.findOne({ _id: new ObjectId(user.activeInstitutionId), status: "ACTIVE" });
  if (!institution) return NextResponse.json({ state: "paused" }, noStore);
  const placement = await acceptedStaffPlacement(database, institution._id, new ObjectId(user.id));
  return NextResponse.json({
    state: "staff_profile",
    college: institution.name,
    name: user.name,
    email: user.email,
    prefill: placement ? { fullName: placement.fullName, designation: placement.designation, employeeId: placement.employeeId, phoneNumber: placement.phoneNumber } : null,
  }, noStore);
}

export const GET = withApiGuard(onboarding, { limit: 30 });
