import { ProductShell } from "@/components/product-shell";
import { requireRole } from "@/lib/auth/session";
import { getUserContext, shellUser } from "@/lib/data/live";
import { getStudentSemesterClasses } from "@/lib/data/student-classes";
import { RegularizeClient } from "./regularize-client";
import { RequestStatusList } from "./request-status-list";
import { PendingLink } from "@/components/pending-controls";
import { getStudentRequests } from "@/lib/data/student-requests";
import { cn } from "@/lib/utils";

export default async function StudentRegularizePage({ searchParams }: { searchParams: Promise<{ subject?: string; tab?: string }> }) {
  const user = await requireRole("student");
  const params = await searchParams;
  const tab = params.tab === "status" ? "status" : "new";
  const [context, semester, mine] = await Promise.all([getUserContext(user), tab === "new" ? getStudentSemesterClasses(user) : null, getStudentRequests(user)]);
  const waiting = mine?.requests.filter((request) => request.status === "PENDING").length ?? 0;
  return (
    <ProductShell role="student" context={context.context} user={shellUser(user, context.detail)}>
      <div className="page-heading">
        <div>
          <span className="eyebrow">{semester?.semester ?? "Current semester"}</span>
          <h1>Regularize attendance.</h1>
          <p>{tab === "status" ? "Every request you sent this semester and what your teachers decided." : <>Pick a date to see the classes held that day, tick the ones you attended but were marked absent, and send one request. Each subject&rsquo;s teacher reviews their own classes.</>}</p>
        </div>
      </div>
      <nav className="report-tabs" aria-label="Regularization">
        <PendingLink className={cn("report-tab", tab === "new" && "active")} aria-current={tab === "new" ? "page" : undefined} href="/student/regularize">New request</PendingLink>
        <PendingLink className={cn("report-tab", tab === "status" && "active")} aria-current={tab === "status" ? "page" : undefined} href="/student/regularize?tab=status">My requests{waiting ? <span className="tab-count">{waiting}</span> : null}</PendingLink>
      </nav>
      {tab === "status" ? <RequestStatusList requests={mine?.requests ?? []} timezone={mine?.timezone ?? "Asia/Kolkata"} />
        : <RegularizeClient classes={semester?.classes ?? []} firstDate={semester?.firstDate ?? null} lastDate={semester?.lastDate ?? null} initialSubject={typeof params.subject === "string" ? params.subject : undefined} />}
    </ProductShell>
  );
}
