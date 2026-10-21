import { notFound, redirect } from "next/navigation";
import { ProductShell } from "@/components/product-shell";
import { requireOnboardedUser } from "@/lib/auth/session";
import { getUserContext, shellUser } from "@/lib/data/live";

export default async function SettingsPage({ params }: { params: Promise<{ role: string }> }) {
  const { role } = await params;
  if (!(["student", "teacher", "admin"] as string[]).includes(role)) notFound();
  const user = await requireOnboardedUser();
  if (user.role !== role) redirect(`/${user.role}`);
  const context = await getUserContext(user);

  return <ProductShell role={user.role} context="Account settings" user={shellUser(user, context.detail)}><div className="page-heading"><div><span className="eyebrow">Settings</span><h1>Simple by default.</h1><p>CollegeBox does not send attendance emails or marketing notifications in this MVP.</p></div></div><section className="surface profile-card"><div className="surface-body form-grid"><div className="field"><label>Interface language</label><input className="input" readOnly value="English" /></div><div className="field"><label>Time zone</label><input className="input" readOnly value="Asia/Kolkata (IST)" /></div><div className="info-panel"><h3>Location permission</h3><p>Managed by your browser and requested only during attendance actions.</p></div></div></section></ProductShell>;
}
