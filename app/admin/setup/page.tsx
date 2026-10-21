import Link from "next/link";
import { CheckCircle2, Circle, Users } from "lucide-react";
import { ObjectId } from "mongodb";
import { ProductShell } from "@/components/product-shell";
import { requireRole } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db/mongodb";
import { collections } from "@/lib/db/models";
import { getUserContext, shellUser } from "@/lib/data/live";
import { CatalogImport } from "./catalog-import";

export default async function CollegeSetupPage() {
  const user = await requireRole("admin");
  const context = await getUserContext(user);
  const institutionId = new ObjectId(user.activeInstitutionId!);
  const data = collections(await getDatabase());
  const [programs, batches, staff, students] = await Promise.all([
    data.programs.countDocuments({ institutionId, status: "ACTIVE" }), data.batches.countDocuments({ institutionId, status: "ACTIVE" }),
    data.staffInvites.countDocuments({ institutionId, role: "teacher", status: { $in: ["ACTIVE", "ACCEPTED"] } }),
    data.memberships.countDocuments({ institutionId, role: "student" }),
  ]);
  const studentInvites = await data.staffInvites.countDocuments({ institutionId, role: "student", status: { $in: ["ACTIVE", "ACCEPTED"] } });
  const steps = [{ label: "Administrator profile", complete: true }, { label: "Academic catalog", complete: programs > 0 && batches > 0 }, { label: "Teacher invitations", complete: staff > 0 }, { label: "Student roster", complete: students > 0 || studentInvites > 0 }];
  return <ProductShell role="admin" context="College setup" user={shellUser(user, context.detail)}><div className="page-heading"><div><span className="eyebrow">College setup / {steps.filter((step) => step.complete).length} of 4</span><h1>{context.institutionName}</h1></div><Link className="button button-secondary" href="/admin/people"><Users size={17} /> People and invitations</Link></div><section><div className="record-list">{steps.map((step) => <div className="record-row" key={step.label}><strong>{step.label}</strong>{step.complete ? <CheckCircle2 size={20} aria-label="Complete" /> : <Circle size={20} aria-label="Pending" />}</div>)}</div></section><section className="surface"><div className="surface-header"><h2>Academic catalog</h2></div><div className="surface-body"><CatalogImport /></div></section></ProductShell>;
}