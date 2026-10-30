import { notFound, redirect } from "next/navigation";
import { ProductShell } from "@/components/product-shell";
import { requireOnboardedUser } from "@/lib/auth/session";
import { getAttendanceMinimum } from "@/lib/data/attendance-minimum";
import { getUserContext, shellUser } from "@/lib/data/live";
import { AttendanceMinimumForm } from "./attendance-minimum-form";
import { PhonePermissions } from "@/components/phone-permissions";

export default async function SettingsPage({ params }: { params: Promise<{ role: string }> }) {
  const { role } = await params;
  if (!(["student", "teacher", "admin"] as string[]).includes(role)) notFound();
  const user = await requireOnboardedUser();
  if (user.role !== role) redirect(`/${user.role}`);
  const [context, minimum] = await Promise.all([getUserContext(user), user.role === "admin" ? getAttendanceMinimum(user) : Promise.resolve(null)]);

  return <ProductShell role={user.role} context="Account settings" user={shellUser(user, context.detail)}><div className="page-heading"><div><span className="eyebrow">Settings</span><h1>Simple by default.</h1><p>CollegeBox never sends marketing messages. Install the app and manage what CollegeBox may use on this phone.</p></div></div><section className="surface profile-card" id="this-phone"><div className="surface-header"><h2>This phone</h2></div><div className="surface-body"><PhonePermissions role={user.role} /></div></section>{minimum !== null ? <section className="surface profile-card"><div className="surface-header"><h2>Attendance rules</h2></div><div className="surface-body"><AttendanceMinimumForm initial={minimum} /></div></section> : null}<section className="surface profile-card"><div className="surface-body form-grid"><div className="field"><label>Interface language</label><input className="input" readOnly value="English" /></div><div className="field"><label>Time zone</label><input className="input" readOnly value="Asia/Kolkata (IST)" /></div></div></section></ProductShell>;
}
