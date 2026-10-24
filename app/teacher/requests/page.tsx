import Form from "next/form";
import { Inbox, Search } from "lucide-react";
import { PendingLink, PendingSubmitButton } from "@/components/pending-controls";
import { ProductShell } from "@/components/product-shell";
import { StatusChip } from "@/components/ui/status-chip";
import { requireRole } from "@/lib/auth/session";
import { getUserContext, shellUser } from "@/lib/data/live";
import { getTeacherRegularizationRequests } from "@/lib/data/regularization";
import { decodeKey, getRegularizableRecords, getTeacherRegisterOptions, type RegisterKey } from "@/lib/data/teacher-register";
import { cn } from "@/lib/utils";
import { MarkPresentForm } from "./mark-present-client";
import { PendingRequests } from "./requests-client";

export default async function TeacherRequestsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireRole("teacher");
  const raw = await searchParams;
  const tab = raw.tab === "mark" ? "mark" : "requests";
  const selectedValue = typeof raw.class === "string" ? raw.class : undefined;
  const [context, requests, options] = await Promise.all([getUserContext(user), getTeacherRegularizationRequests(user), tab === "mark" ? getTeacherRegisterOptions(user) : []]);
  const selected = options.find((option) => option.value === selectedValue);
  const regularizable = selected ? await getRegularizableRecords(user, decodeKey(selected.value, true) as RegisterKey) : null;
  return (
    <ProductShell role="teacher" context={context.context} user={shellUser(user, context.detail)}>
      <div className="page-heading">
        <div>
          <span className="eyebrow">Attendance regularization</span>
          <h1>Requests.</h1>
          <p>Approve students&rsquo; regularization requests, or mark students present yourself for any session you took this semester. Both tag the record as regularized.</p>
        </div>
      </div>
      <nav className="report-tabs" aria-label="Regularization">
        <PendingLink className={cn("report-tab", tab === "requests" && "active")} aria-current={tab === "requests" ? "page" : undefined} href="/teacher/requests">Student requests ({requests.pending.length})</PendingLink>
        <PendingLink className={cn("report-tab", tab === "mark" && "active")} aria-current={tab === "mark" ? "page" : undefined} href="/teacher/requests?tab=mark">Mark present</PendingLink>
      </nav>
      {tab === "mark" ? (
        <section className="surface">
          <Form className="surface-body form-grid report-picker" action="/teacher/requests">
            <input type="hidden" name="tab" value="mark" />
            <p className="record-note">Choose one of your classes and subjects. You can mark absent or awaiting-review students present for any session you took in the current semester.</p>
            <div className="field">
              <label htmlFor="markClass">Class, subject and type</label>
              <select className="select" id="markClass" name="class" defaultValue={selected?.value ?? ""} required>
                <option value="" disabled>Choose a class and subject you taught</option>
                {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
            </div>
            <PendingSubmitButton variant="secondary" pendingLabel="Loading students…"><Search size={17} /> Show students</PendingSubmitButton>
          </Form>
          {regularizable ? (
            <div className="surface-body">
              {!regularizable.currentSemester ? <p className="record-note">That semester has ended for this batch, so its attendance can no longer be changed by teachers. Ask your administrator if a correction is needed.</p>
                : regularizable.students.length ? <MarkPresentForm key={selected?.value} students={regularizable.students} />
                : <p className="record-note">Everyone was present in these sessions. Nothing to regularize.</p>}
            </div>
          ) : null}
        </section>
      ) : <>

      <section className="surface">
        <div className="surface-header"><h2>Waiting for you ({requests.pending.length})</h2></div>
        <div className="surface-body">
          {requests.pending.length === 0 ? (
            <div className="empty-state">
              <div>
                <span className="empty-state-icon"><Inbox size={26} /></span>
                <h3>No pending requests</h3>
                <p>New regularization requests from your students will appear here.</p>
              </div>
            </div>
          ) : (
            <PendingRequests requests={requests.pending} />
          )}
        </div>
      </section>

      {requests.decided.length ? (
        <section className="surface">
          <div className="surface-header"><h2>Recently decided</h2></div>
          <div className="surface-body record-list">
            {requests.decided.map((request) => (
              <div className="record-row" key={request.id}>
                <div>
                  <div className="record-title">{request.studentName}{request.rollNumber ? ` · ${request.rollNumber}` : ""}</div>
                  <div className="record-subtitle">{[request.subjectName, request.className, `Session ${request.sessionDate}`].filter(Boolean).join(" · ")}</div>
                  {request.decisionNote ? <p className="record-note">Note: {request.decisionNote}</p> : null}
                </div>
                <div className="record-subtitle">{request.decidedAt}</div>
                <StatusChip status={request.status === "APPROVED" ? "REGULARIZED" : "ABSENT"} />
              </div>
            ))}
          </div>
        </section>
      ) : null}
      </>}
    </ProductShell>
  );
}
