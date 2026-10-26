import Link from "next/link";
import { redirect } from "next/navigation";
import { ObjectId } from "mongodb";
import { Wordmark } from "@/components/wordmark";
import { requireUser, dashboardFor } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db/mongodb";
import { collections } from "@/lib/db/models";
import { StaffInviteError, validateStudentPlacement } from "@/lib/auth/staff-invites";
import { InvitedStudentProfile } from "./student-profile-client";

export default async function InvitedStudentPage() {
  const user = await requireUser();
  if (user.onboardingComplete || user.role !== "student" || !user.activeInstitutionId || !user.studentInviteId) redirect(dashboardFor(user));
  const database = await getDatabase();
  const institutionId = new ObjectId(user.activeInstitutionId);
  const invite = await collections(database).staffInvites.findOne({ _id: new ObjectId(user.studentInviteId), institutionId, status: "ACCEPTED", role: "student", acceptedByUserId: new ObjectId(user.id) });
  const institution = await collections(database).institutions.findOne({ _id: institutionId, status: "ACTIVE", registrationStatus: "APPROVED" });
  if (!invite?.studentPlacement || !institution) return <main className="auth-page"><section className="auth-card"><Wordmark /><h1>Student invitation unavailable.</h1><Link href="/get-started">Return to your account</Link></section></main>;
  let catalog;
  try { catalog = await validateStudentPlacement(database, institutionId, invite.studentPlacement); }
  catch (error) { if (!(error instanceof StaffInviteError)) throw error; return <main className="auth-page"><section className="auth-card"><Wordmark /><h1>Academic placement needs review.</h1><p>{error.message}</p><Link href="/get-started">Return to your account</Link></section></main>; }
  return <main className="auth-page"><section className="auth-card wide-auth-card"><Wordmark /><div className="auth-copy"><h1 className="display-type">Confirm your student profile.</h1><p>{institution.name}</p></div><InvitedStudentProfile details={{ name: invite.studentPlacement.fullName, email: user.email, roll: invite.studentPlacement.rollNumber, enrollment: invite.studentPlacement.enrollmentNumber ?? null, labGroup: catalog.classOption.labGroups?.find((group) => invite.studentPlacement?.labGroupId && group._id.equals(invite.studentPlacement.labGroupId))?.name ?? null, college: institution.name, program: catalog.program.name, batch: catalog.batch.label, term: catalog.term.name, domain: catalog.domain.name, className: catalog.classOption.name }} /></section></main>;
}