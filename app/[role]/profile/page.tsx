import { notFound, redirect } from "next/navigation";
import { ProductShell } from "@/components/product-shell";
import { requireOnboardedUser } from "@/lib/auth/session";
import { getUserContext, shellUser } from "@/lib/data/live";

export default async function GenericProfilePage({ params }: { params: Promise<{ role: string }> }) {
  const { role } = await params;
  if (!(["teacher", "admin"] as string[]).includes(role)) notFound();
  const user = await requireOnboardedUser();
  if (user.role !== role) redirect(`/${user.role}`);
  const context = await getUserContext(user);

  return <ProductShell role={user.role} context="Profile" user={shellUser(user, context.detail)}><div className="page-heading"><div><span className="eyebrow">Profile</span><h1>{user.name}</h1><p>{context.detail}</p></div></div><section className="surface profile-card"><div className="surface-body form-grid"><div className="two-column-fields"><div className="field"><label>Full name</label><input className="input" readOnly value={context.profile?.fullName ?? user.name} /></div><div className="field"><label>Google account</label><input className="input" readOnly value={user.email} /></div><div className="field"><label>Role</label><input className="input" readOnly value={user.role === "admin" ? "Administrator" : "Teacher"} /></div><div className="field"><label>Designation</label><input className="input" readOnly value={context.profile?.designation ?? ""} /></div><div className="field"><label>Employee ID</label><input className="input" readOnly value={context.profile?.employeeId ?? "—"} /></div><div className="field"><label>Phone number</label><input className="input" readOnly value={context.profile?.phoneNumber ?? "—"} /></div><div className="field full-field"><label>Institution</label><input className="input" readOnly value={context.institutionName} /></div></div></div></section></ProductShell>;
}
