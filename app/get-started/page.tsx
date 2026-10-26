import Link from "next/link";
import { Inbox, ShieldCheck } from "lucide-react";
import { ObjectId } from "mongodb";
import { NotInvited } from "@/components/not-invited";
import { Wordmark } from "@/components/wordmark";
import { requireUser } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db/mongodb";
import { collections } from "@/lib/db/models";
import { AccountActions } from "./account-actions";

export default async function GetStartedPage() {
  const user = await requireUser();
  const data = collections(await getDatabase());
  const memberships = await data.memberships.find({ userId: new ObjectId(user.id) }).toArray();
  const invites = await data.staffInvites.find({ normalizedEmail: user.email.toLowerCase(), status: "ACTIVE", expiresAt: { $gt: new Date() } }).sort({ createdAt: -1 }).limit(50).toArray();
  const institutions = await data.institutions.find({ _id: { $in: [...memberships.map((member) => member.institutionId), ...invites.map((invite) => invite.institutionId)] } }).toArray();
  const institutionMap = new Map(institutions.map((college) => [college._id.toString(), college]));
  const active = (id: ObjectId) => { const college = institutionMap.get(id.toString()); return college?.status === "ACTIVE" && college.registrationStatus === "APPROVED"; };
  const openInvites = invites.filter((invite) => active(invite.institutionId));
  if (!memberships.length && !openInvites.length && !user.isPlatformOperator) return <NotInvited email={user.email} />;
  return <main className="legal-page"><div className="legal-content"><Wordmark /><div className="page-heading"><div><span className="eyebrow">{user.email}</span><h1>Your CollegeBox account.</h1></div></div><AccountActions invitations={openInvites.map((invite) => ({ id: invite._id.toString(), college: institutionMap.get(invite.institutionId.toString())!.name, role: invite.role }))} memberships={memberships.map((membership) => ({ institutionId: membership.institutionId.toString(), college: institutionMap.get(membership.institutionId.toString())?.name ?? "College", role: membership.role, status: active(membership.institutionId) ? membership.status : "DEACTIVATED", profileComplete: Boolean(membership.role === "student" ? membership.studentProfile : membership.staffProfile) }))} /><div className="form-grid"><div className="info-panel"><h3><Inbox size={17} /> Joining another college</h3><p>CollegeBox is invite only. Ask that college&apos;s administrator to invite this Google account.</p></div>{user.isPlatformOperator ? <Link className="button button-secondary" href="/platform"><ShieldCheck size={18} /> CollegeBox operator dashboard</Link> : null}</div></div></main>;
}