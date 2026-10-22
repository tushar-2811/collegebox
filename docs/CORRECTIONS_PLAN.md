# Student Correction Requests — Implementation Plan

| Field | Value |
| --- | --- |
| Status | Superseded — implemented as attendance regularization (see PRD §7.7) |
| Requirement | [PRD §7.7](./PRD.md), §5.1, §8.1 "Regularization pending" (originally "Pending correction"), acceptance criterion #10 |
| Last updated | 22 October 2026 |

> **Implementation note (22 October 2026).** The student-initiated flow shipped as **attendance regularization** ([PRD §7.7](./PRD.md), [TRD §7.7](./TRD.md)), not as the design below. What was built differs from this plan:
>
> - Collection `regularizationRequests` (statuses `PENDING`, `APPROVED`, `REJECTED`, `CLOSED`) instead of `correctionRequests`; endpoints `POST /api/v1/regularization-requests` and `PATCH /api/v1/regularization-requests/{id}`; rules in `lib/domain/regularization.ts`.
> - Only `ABSENT` records in a `CLOSED` session of the student's current semester are eligible; there is no 7-day request window.
> - A free-text reason of 10–500 characters replaces reason codes. At most two requests per record: one resubmission after a rejection, and a request closed by a direct review also uses an attempt.
> - Only the session's teacher decides, with no 7-day limit. Approval sets `PRESENT_MANUAL` and `regularizedAt`; rejection requires a 2–200 character note shown to the student.
> - Direct review through `PATCH /api/v1/attendance-records/{id}` closes a pending request as `CLOSED`.
> - Student history shows "Regularization pending", "Teacher declined", and "Regularized"; teachers have a **Requests** page with a navigation badge; detail exports gain a "Regularized" column.
>
> Not built and still future work: administrator escalation and an admin request queue (including decisions after a teacher rejection), student withdrawal of a pending request, `CORRECTION_UPDATE` email notifications, requests on `PRESENT_UNVERIFIED` records, and supporting-document uploads. The sections below are kept as the original plan for reference.

## 1. What exists today

- A session-owning teacher (until seven days after close) or a college admin can set any record to `PRESENT_MANUAL` or `ABSENT` with a free-text reason: `PATCH /api/v1/attendance-records/{id}`. The change is audited and uses optimistic concurrency on `updatedAt`.
- The seven-day teacher limit is `canReviewAttendance` in `lib/domain/access-policy.ts`.
- Students cannot ask for anything. A student who was wrongly marked absent has to find the teacher offline, and nothing records that they asked.

The plan below adds the student-initiated part and reuses the existing review path for the decision.

## 2. Rules

| Rule | Decision |
| --- | --- |
| Who can request | The approved student who owns the record. |
| Which records | `ABSENT` and `PRESENT_UNVERIFIED` records in a `CLOSED` session. Verified or manual presence cannot be disputed by the student. |
| Request window | Until 7 × 24 hours after `session.closedAt` (same clock as the teacher window). |
| Requested outcome | Always "mark me present" → `PRESENT_MANUAL` on approval. |
| Reason | Required reason code plus an optional note of up to 500 characters. Codes: `DEVICE_FAILURE`, `CONNECTIVITY_FAILURE`, `LOCATION_FAILURE`, `WAS_PRESENT_OTHER`. No file uploads in the first version. |
| One at a time | At most one `OPEN` request per record. After a rejection the student cannot reopen it; an admin can still change the record. |
| Who decides | The session's teacher while the 7-day window is open; after that only a college admin. Admins can decide at any time. |
| Decision | Approve (record → `PRESENT_MANUAL`) or reject (record unchanged). Both need a decision reason (2–200 characters). |
| Stale requests | If the record changed after the request was created (for example the teacher already fixed it), approval returns 409 and the reviewer must re-check. A request whose record is already `PRESENT_MANUAL` is closed as `RESOLVED_ELSEWHERE`. |
| Student withdraws | Allowed while `OPEN`. |
| Reporting | The record keeps its current result; dashboards and exports show a "Pending correction" label beside it. Percentages do not change until a decision is made. |
| Rate limit | 10 requests per student per day (via `withApiGuard` limit and a daily count check). |

## 3. Data model

New collection `correctionRequests` (tenant-owned, strict validator added to `lib/db/schema.ts` and `lib/db/models.ts`):

| Field | Type | Notes |
| --- | --- | --- |
| `institutionId` | ObjectId | Tenant key |
| `recordId`, `sessionId`, `studentId`, `teacherId` | ObjectId | Snapshot of ownership at request time |
| `recordStatusAtRequest` | enum | `ABSENT` or `PRESENT_UNVERIFIED` |
| `recordUpdatedAt` | date | Used for the stale check |
| `reasonCode` | enum | See rules |
| `note` | string \| null | ≤ 500 characters, never exported |
| `status` | enum | `OPEN`, `APPROVED`, `REJECTED`, `WITHDRAWN`, `RESOLVED_ELSEWHERE` |
| `decidedBy`, `decidedAt`, `decisionReason`, `decidedAs` | optional | `decidedAs` = `TEACHER` or `ADMIN` |
| `createdAt`, `updatedAt` | date | |

Indexes:

- Unique partial `(institutionId, recordId)` where `status = OPEN` — one open request per record.
- `(institutionId, teacherId, status, createdAt)` — teacher queue.
- `(institutionId, status, createdAt)` — admin queue.
- `(institutionId, studentId, createdAt desc)` — student history.

No change to `attendanceRecords`; the "pending" label is derived by joining open requests.

## 4. API

All routes use `withApiGuard`, Zod validation and a MongoDB transaction with an audit event.

| Method and path | Caller | Behaviour |
| --- | --- | --- |
| `POST /api/v1/correction-requests` | Student | Body `{ recordId, reasonCode, note? }`. Checks ownership, record status, closed session, window, no open request, daily limit. Audit `CORRECTION_REQUESTED`. |
| `POST /api/v1/correction-requests/{id}/withdraw` | Student | `OPEN` → `WITHDRAWN`. Audit `CORRECTION_WITHDRAWN`. |
| `PATCH /api/v1/correction-requests/{id}` | Teacher or admin | Body `{ decision: "approve" \| "reject", reason }`. Teacher allowed only for own session within the window; admin always (with the existing 30-minute recent-sign-in rule). Approve updates the record to `PRESENT_MANUAL` with `reviewedBy/reviewedAt`, guarded by `recordUpdatedAt`. Audit `CORRECTION_APPROVED` / `CORRECTION_REJECTED` with before/after status. |

Shared rules go in `lib/domain/corrections.ts` (pure functions, unit-tested): `canRequestCorrection`, `correctionDecider`, `isCorrectionWindowOpen`.

When a teacher or admin uses the existing `PATCH /attendance-records/{id}` on a record with an open request, the same transaction closes the request as `RESOLVED_ELSEWHERE`.

## 5. Screens

- **Student history** (`/student/history`): "Request correction" button on eligible rows, a small form (reason code + note), and a status chip on rows with requests. Student dashboard shows the count of open requests.
- **Teacher dashboard** (`/teacher`): a "Corrections" queue with student, session, current result, reason and note; Approve / Reject with a required reason. The live session page shows a badge when a closed session has open requests.
- **Admin** (`/admin`): "Corrections past the teacher window" queue plus all open requests, with the same decision dialog.
- **Status mapping** (`lib/design/status.ts`): add a "Pending correction" chip (icon + label, never colour alone).
- **Reports and exports**: add a "Correction status" column (`None`, `Open`, `Approved`, `Rejected`) to detail exports. Summary percentages stay based on the record result.

## 6. Notifications

In-app state is the source of truth. When email is configured, queue optional messages through the existing outbox: to the teacher when a request is created, and to the student when it is decided. This needs a new `CORRECTION_UPDATE` value in the `emailOutbox.kind` enum.

## 7. Tests

- Unit: window boundaries (exactly 7 days, 7 days + 1 ms), eligible statuses, decider selection, daily limit.
- Integration (disposable replica set, `lib/db/workflows.integration.test.ts`): duplicate concurrent requests create one; teacher denied after the window and admin allowed; approve after a manual change returns 409; direct record review closes the open request; another student, teacher or college cannot read or decide; every transition writes one audit event.
- UI: request, withdraw, approve and reject flows at 390 px and 1280 px.

## 8. Delivery order

1. Schema, models, validators, indexes (`npm run db:schema`) and domain rules with unit tests.
2. Student request and withdraw endpoints and the history UI.
3. Teacher and admin decision endpoint, queues, and closing open requests from direct review.
4. Pending-correction label in dashboards and the export column.
5. Optional email notifications.
6. Update PRD §7.7/§8.1, TRD §7.7 and DATABASE.md to "implemented".

## 9. Open questions

1. Should students be able to request a correction on `PRESENT_UNVERIFIED` records, or should those stay purely in the teacher's review queue?
2. Is "7 × 24 hours after close" acceptable, or does the college want 7 calendar days in its own timezone?
3. Should a student be allowed one appeal to the admin after a teacher rejection?
4. Do colleges need supporting-document uploads (for example medical notes)? That would add file storage, which the MVP currently avoids.
