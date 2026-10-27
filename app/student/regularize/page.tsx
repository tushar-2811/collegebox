import { ProductShell } from "@/components/product-shell";
import { requireRole } from "@/lib/auth/session";
import { getUserContext, shellUser } from "@/lib/data/live";
import { getStudentSemesterClasses } from "@/lib/data/student-classes";
import { RegularizeClient } from "./regularize-client";

export default async function StudentRegularizePage({ searchParams }: { searchParams: Promise<{ subject?: string }> }) {
  const user = await requireRole("student");
  const [context, semester, params] = await Promise.all([getUserContext(user), getStudentSemesterClasses(user), searchParams]);
  return (
    <ProductShell role="student" context={context.context} user={shellUser(user, context.detail)}>
      <div className="page-heading">
        <div>
          <span className="eyebrow">{semester?.semester ?? "Current semester"}</span>
          <h1>Regularize attendance.</h1>
          <p>Pick a date to see the classes held that day, tick the ones you attended but were marked absent, and send one request. Each subject&rsquo;s teacher reviews their own classes.</p>
        </div>
      </div>
      <RegularizeClient classes={semester?.classes ?? []} firstDate={semester?.firstDate ?? null} lastDate={semester?.lastDate ?? null} initialSubject={typeof params.subject === "string" ? params.subject : undefined} />
    </ProductShell>
  );
}
