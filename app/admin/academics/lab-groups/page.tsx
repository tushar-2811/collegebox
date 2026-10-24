import Form from "next/form";
import { Search } from "lucide-react";
import { PendingSubmitButton } from "@/components/pending-controls";
import { ProductShell } from "@/components/product-shell";
import { requireRole } from "@/lib/auth/session";
import { decodeLabGroupKey, getLabGroupClassOptions, getLabGroupRoster } from "@/lib/data/lab-groups";
import { getUserContext, shellUser } from "@/lib/data/live";
import { LabGroupsEditor } from "./lab-groups-client";

export default async function LabGroupsPage({ searchParams }: { searchParams: Promise<{ class?: string | string[] }> }) {
  const user = await requireRole("admin");
  const raw = (await searchParams).class;
  const key = decodeLabGroupKey(typeof raw === "string" ? raw : null);
  const [context, options, roster] = await Promise.all([getUserContext(user), getLabGroupClassOptions(user), key ? getLabGroupRoster(user, key) : null]);
  return (
    <ProductShell role="admin" context={context.context} user={shellUser(user, context.detail)}>
      <div className="page-heading">
        <div>
          <span className="eyebrow">Academics</span>
          <h1>Lab groups.</h1>
          <p>Labs seat part of a class, so each class is split into groups (for example G1, G2, G3). Teachers start a lab for one group, and only that group is on the roster.</p>
        </div>
      </div>
      <section className="surface">
        <Form className="surface-body form-grid report-picker" action="/admin/academics/lab-groups">
          <div className="field">
            <label htmlFor="labClass">Class</label>
            <select className="select" id="labClass" name="class" defaultValue={typeof raw === "string" ? raw : ""} required>
              <option value="" disabled>Choose a class</option>
              {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </div>
          <PendingSubmitButton variant="secondary" pendingLabel="Loading class…"><Search size={17} /> Open class</PendingSubmitButton>
        </Form>
      </section>
      {roster ? <LabGroupsEditor key={`${roster.label}-${roster.groups.map((group) => group.id).join(",")}`} roster={roster} /> : null}
    </ProductShell>
  );
}
