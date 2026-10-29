# CollegeBox.com Technical Requirements Document

> Status (26 October 2026): this document describes the code as built: invite-only sign-in for every account, Excel-only student and teacher roster imports with required student enrollment numbers and unique staff employee IDs, 18 MongoDB collections with strict validators and 54 managed indexes, a required subject and Lecture/Lab type on every new attendance session, class lab groups with group-scoped lab rosters, a one-phone-per-check-in device check, best-of-several-readings location capture with a 50 m accuracy limit, optional Resend email, platform operators (with review of institution applications already pending), approval of already-pending students and roster invitations, idempotent session start, scheduled and lazy session finalization, cursor-streamed exports, subject-wise student regularization requests decided in batches by the session's teacher, teacher regularization of their own sessions for the whole active semester (the seven-day teacher limit was removed), and semester-wise student, teacher-register, and class-semester reports downloaded as Excel (xlsx) only; PDF downloads were removed. Items not yet built are marked **Planned**, notably administrator escalation of regularization requests (see [Corrections plan](CORRECTIONS_PLAN.md)), rotating codes and saved room locations (see [Geofencing options](GEOFENCING.md)), the `{data, meta}` API envelope, and several CI suites. Hosting is in [Deployment](DEPLOYMENT.md).

| Field | Value |
| --- | --- |
| Document status | MVP implementation baseline |
| Product | CollegeBox.com |
| Release | MVP |
| Revision | 0.5 — staff invitations and filtered exports |
| Related documents | [Product Requirements Document](./PRD.md) · [Database architecture](./DATABASE.md) · [Design consistency guide](./DESIGN.md) · [Geofencing options](./GEOFENCING.md) |
| Primary data region | AWS `ap-south-1` (Mumbai) |
| Last updated | 26 October 2026 |

## 1. Purpose

This document defines the MVP implementation plan for CollegeBox. It covers the web architecture, Firebase Google authentication, MongoDB data model, APIs, attendance protocol, tenant isolation, shared design system, security controls, testing, and deployment.

This revision intentionally removes Supabase, PostgreSQL, dedicated monitoring, realtime infrastructure, background export jobs, and temporary export storage. Email is limited to an optional Resend integration for invitations and updates on pending college applications, delivered from an encrypted MongoDB outbox. The MVP uses a smaller architecture while preserving the product's attendance, privacy, and reporting rules.

The most important technical outcomes are:

- Institution data is isolated in every server-side database operation.
- Firebase Authentication is used only for Google sign-in and session identity.
- MongoDB is the source of truth for roles, academic data, attendance, and audit history.
- Attendance decisions use server time and idempotent database operations.
- Raw coordinates expire automatically after 30 days.
- The live teacher roster uses five-second polling instead of realtime infrastructure.
- XLSX files are generated on demand and are not stored; PDF and CSV are not offered for any download or upload.

## 2. MVP architecture

### 2.1 Technology stack

| Layer | Selection | Responsibility |
| --- | --- | --- |
| Web application | Next.js App Router with TypeScript | Responsive PWA, pages, server actions, and HTTP APIs |
| UI | Tailwind CSS, semantic CollegeBox tokens, and accessible headless components | Mobile-first interface governed by [DESIGN.md](./DESIGN.md) |
| Authentication | Firebase Authentication with Google provider only | Google identity and identity-token issuance |
| Server authentication | Firebase Admin SDK session cookies | Secure server-side sessions and token verification |
| Database | MongoDB Atlas on AWS `ap-south-1` | Tenant, academic, attendance, and audit data |
| Data access | Official MongoDB Node.js driver | Collections, indexes, atomic updates, and transactions |
| Validation | Zod request schemas and MongoDB collection validators | Runtime API and persistence validation |
| Live roster | Five-second authenticated polling | Teacher roster refresh without a realtime service |
| Exports | Server-generated XLSX streams (Excel only) | Immediate authorized downloads without file storage |
| Hosting | Vercel (`vercel.json` region `bom1`, Mumbai) | Web and API deployment |
| Scheduler | Cloudflare Worker Cron Trigger | Calls `/api/v1/cron/finalize-sessions` and `/api/v1/cron/send-emails` every minute with `CRON_SECRET`; see [Deployment](DEPLOYMENT.md) |
| Email (optional) | Resend | Invitation and college-application email from the `emailOutbox` collection; delivery status via a signed webhook |
| CI/CD | GitHub Actions | Install, dependency audit, lint, tests, build, and type check (§13.1) |

There is no SMS or push provider, Redis instance, object-storage bucket, realtime provider, Sentry project, or dedicated monitoring system in the MVP.

### 2.2 Deployment environments

- Development, staging, and production use separate Firebase projects and MongoDB databases.
- The production Atlas cluster is deployed in Mumbai (`ap-south-1`).
- Server-side Next.js compute is placed in Mumbai or the nearest supported India region.
- Preview deployments never connect to production Firebase or MongoDB resources.
- Secrets are stored in the hosting platform's secret manager and never committed.
- The application server is the only component allowed to connect to MongoDB.

### 2.3 System context

```mermaid
flowchart LR
    Student[Student phone] -->|HTTPS| Web[Next.js PWA]
    Teacher[Teacher phone] -->|HTTPS| Web
    Admin[Admin browser] -->|HTTPS| Web
    Web -->|Google sign-in| Firebase[Firebase Authentication]
    Web -->|Secure session cookie| API[Next.js Node.js API]
    API -->|Firebase Admin verification| Firebase
    API -->|Scoped queries and transactions| Mongo[(MongoDB Atlas)]
    API -->|Stream response| Export[XLSX download]
```

### 2.4 Trust boundaries

- Browsers are untrusted. The server validates identity, roles, codes, coordinates, accuracy, session state, and every identifier.
- Firebase proves the Google identity. It does not determine CollegeBox roles or college membership.
- MongoDB is authoritative for institution membership, roles, enrolment, the academic catalog, attendance, and review and regularization permissions.
- The browser never receives the MongoDB connection string or Firebase Admin credentials.
- Client device clocks are ignored for attendance-window and code decisions; the client `capturedAt` is only checked to be within two minutes of server time.
- Browser location is supporting evidence, not tamper-proof proof of presence.

### 2.5 MongoDB connection management

- The server reuses one cached `MongoClient` promise per warm Node.js process rather than opening a connection per request.
- Production connection settings use `minPoolSize: 0`, `maxPoolSize: 10`, 5-second selection/connect timeouts, and retryable reads and writes.
- The exact maximum pool size is load-tested against the selected Atlas tier before launch; the initial value is 10 connections per server instance.
- Attendance workflows require an Atlas deployment that supports replica-set transactions.
- API routes that use the MongoDB driver run in the Node.js runtime, not an edge runtime.

## 3. Repository and application structure

The MVP remains a single Next.js codebase. Separate microservices are not required.

```text
app/
  globals.css         Semantic design-token entry point
  page.tsx            Landing page
  sign-in/            Firebase Google sign-in and MongoDB user upsert
  onboarding/         "Not invited yet"/pending-status page; invited-student/ confirms roster details
  student/            Semester report dashboard, check-in, history, regularization requests
  teacher/            Session start, roster, review, regularization requests, class register and class semester reports
  admin/              Academic setup, lab groups, people/approvals, roster import, semester advancement
  college/register/   Notice that CollegeBox is invite only (self-application removed)
  platform/           Platform-operator review of applications already pending
  internal/           Platform-operator college creation (the only way to add a college)
  reports/            Administrator filtered report preview and exports (teachers are redirected to /teacher/reports)
  api/v1/             Versioned Node.js route handlers
components/
  ui/                 Buttons, fields, dialogs, tables, status chips
  product-shell.tsx   Shared role-aware desktop/mobile navigation
lib/
  firebase/           Firebase client and Admin initialization
  db/                 Cached MongoDB client
  domain/             Attendance types, distance, status rules, and unit tests
  security/           AES-256-GCM location encryption, API guard, and check-in device token
  email/              Encrypted email outbox and Resend delivery
scripts/
  ensure-indexes.ts   Idempotent collection and index setup
public/images/        Original approved CollegeBox hero asset
```

Business rules must live in server-side domain modules. React components may request actions and render results but may not independently decide permissions or attendance status.

### 3.1 Design system implementation

- [DESIGN.md](./DESIGN.md) is the visual and interaction source of truth.
- Semantic CSS custom properties implement color, typography, spacing, radius, border, elevation, and motion tokens.
- Tailwind theme values map to those custom properties; feature code does not introduce arbitrary colors for covered semantic roles.
- Barlow Condensed, Inter, and IBM Plex Mono are loaded through the Next.js font loader and bundled at build time.
- Attendance labels, icons, text colors, and backgrounds come from one typed `attendanceStatusPresentation` mapping.
- Shared components cover buttons, fields, selectors, status chips, metric cards, navigation, dialogs, sheets, tables, empty states, and chart foundations.
- Lucide is the functional icon source. Emoji and improvised CSS or inline-SVG drawings are not used as product icons or illustrations.
- Logo, doodle, illustration, and photography files must be original approved assets with a documented source.
- Role-aware navigation uses the same route and label definitions on mobile bottom navigation and desktop navigation.
- Product screens remain functional without animation and honour `prefers-reduced-motion`.
- Component states are reviewed in Storybook or an equivalent local component catalogue before they are reused across routes (Planned; no catalogue exists yet).

## 4. Authentication and sessions

### 4.1 Google-only sign-in

Google is the only sign-in provider.

1. The browser initializes Firebase Authentication with the environment's public Firebase configuration.
2. The user signs in with `GoogleAuthProvider` (with `prompt: select_account`, so the account chooser always appears) using redirect on mobile and popup where reliably supported.
3. Firebase returns a short-lived ID token.
4. The browser sends the ID token (and an optional invitation token) to `POST /api/v1/auth/session`. The request is protected by the same-origin check in §8.1 rather than a CSRF token.
5. The server verifies the token with Firebase Admin (including revocation) and requires:
   - A valid signature and audience.
   - A Google `auth_time` within the last five minutes.
   - `email_verified = true`.
   - `firebase.sign_in_provider = google.com`.
6. Before creating any `users` document, `upsertUserFromFirebase` (`lib/auth/session.ts`) calls `isInvitedOrMember` (`lib/auth/access.ts`). The sign-in is allowed when an invitation token is presented, an `ACTIVE` unexpired invite exists for the normalized email, the user (by Firebase UID or email) already has a membership in any status, or the user is an `ACTIVE` platform operator. Otherwise the route returns `403 { code: "NOT_INVITED", error: "You are not invited by any college. ..." }`, no user record is created, and the sign-in screen shows "You are not invited by any college".
7. The server creates a secure Firebase session cookie with a 14-day expiry (the Firebase maximum).
8. The browser clears its temporary client authentication state after the server session is established, and also after a failed session request so the next attempt can choose another Google account.

The session cookie must be `HttpOnly`, `Secure` in production, `SameSite=Lax`, restricted to the application domain, and validated on every protected server request.

Returning users are not asked to sign in again while the cookie is valid: the landing page (`/`) and `/sign-in` call `redirectSignedInUser()` (`lib/auth/redirect-signed-in.ts`), which verifies the cookie and redirects to the user's dashboard or current onboarding step (`onboardingDestination`). Visitors without a valid session see those pages normally. Administrator actions still require a sign-in within the last 30 minutes.

### 4.2 Sign-out and revocation

- `DELETE /api/v1/auth/session` clears the cookie.
- Every sign-out button uses the shared `useSignOut` hook (`lib/auth/use-sign-out.ts`), used by `components/product-shell.tsx` and `app/get-started/account-actions.tsx`. While signing out, the buttons are disabled with a spinner and "Signing out…", the app is dimmed with `aria-busy` and shows a "Signing out…" banner until the sign-in page loads. On failure it shows "Couldn't sign out. Check your connection and try again." and re-enables the buttons.
- Deactivating a compromised or privileged account deactivates the MongoDB membership. Revoking Firebase refresh tokens at the same time is Planned.
- Administrator and platform-operator mutations require a Google sign-in within the previous 30 minutes (`withApiGuard` `recentAdmin`).
- The API checks the current MongoDB membership status even when the Firebase session remains valid.

### 4.3 Account creation, invitations, and email

- CollegeBox is invite only (§4.1). The first successful invited sign-in creates a `users` document keyed by the Firebase UID. `npm run db:create-platform-operator -- --email <address>` may pre-create an operator's user with the placeholder `firebaseUid` `pending:<email>`, which the first sign-in replaces with the real UID (matched by email). Signed-in accounts with no membership, open invite, or operator access (older sessions) see a "Not invited yet" page on `/get-started` and `/onboarding`.
- Students join only through an administrator's roster import and an exact-email invitation (§4.4). Student self-registration (`POST /api/v1/onboarding`, `GET /api/v1/onboarding/options`) was removed; memberships already `PENDING` from it can still be approved or rejected.
- New colleges are created only by a platform operator at `/internal/add-new-college`; college self-application (`POST /api/v1/institution-applications`) was removed. A college's first administrator link is issued when an operator creates the college, when an operator approves an application already pending, or with the `db:create-admin-invite` CLI; the CLI link may optionally be bound to an exact Google email.
- An approved college administrator adds a teacher or additional administrator's exact Google email to `staffInvites` and receives a copyable link, which is also emailed when email is configured.
- Each link contains a 256-bit random token; MongoDB stores only its SHA-256 hash. Links are single-use and expire after seven days.
- Email-bound invitations require the verified Google email to match before the invitation is atomically consumed.
- After acceptance, teachers and administrators complete a bounded profile containing full name, designation, optional employee ID, and optional phone number (`POST /api/v1/staff-onboarding`). For a teacher whose accepted invitation carries a `staffPlacement` (§4.4), the form is prefilled, the phone number is required, and the employee ID is read-only; the server always uses the invitation's employee ID. Every saved profile with an employee ID also stores the lower-cased `normalizedEmployeeId`, unique within the college; a duplicate returns 409.
- College administrators can revoke unused invitations and deactivate or reactivate teacher memberships.
- Email is optional. When `RESEND_API_KEY`, `EMAIL_FROM`, `EMAIL_ENCRYPTION_KEY` (at least 32 characters), and `APP_BASE_URL` are set, staff, administrator, and student invitations, invitation resends, and approved/rejected updates for applications already pending are queued in `emailOutbox`. Recipient and content are AES-256-GCM encrypted; the protected `GET /api/v1/cron/send-emails` job sends them with backoff (up to 5 attempts; the payload expires after 6 hours and the row after 30 days). `POST /api/v1/email/webhook` records Resend delivery status and requires `RESEND_WEBHOOK_SECRET` (Svix signature).
- If email is not configured or fails, every flow falls back to a copyable one-time link. No SMS, push, or attendance-session alerts are sent.
- Users see all invitation and workflow states inside the web application.

### 4.4 Academic catalog and roster onboarding

- Academic terms belong to a course. Each batch stores one `activeTermId`, which must reference an active term from the same institution and course.
- Student requests cannot insert or update institutions, programs, embedded domains/classes, batches, or academic terms. Students never choose catalog fields; the registered-college picker and self-onboarding form (`lib/data/academic-catalog.ts`) were removed.
- Memberships left `PENDING` by the removed self-registration are approved or rejected in `/admin/people` (`PATCH /api/v1/staff-memberships/{id}` with `approve`, `reject`, `deactivate`, or `reactivate`).
- Roster import: an administrator uploads an Excel `.xlsx` file (at most 200 KB and 100 students) for an exact program, batch, domain, and class to `POST /api/v1/student-invites`, sent as base64 `fileBase64` (the route raises the body limit to 300 KB with `withApiGuard` `maxBodyBytes`). `GET /api/v1/student-invites` (administrator) downloads the template `collegebox-student-roster.xlsx`, whose columns are text-formatted so leading zeros survive. `parseStudentRoster` (`lib/domain/roster.ts`, a wrapper over the generic `parseRoster` shared with the teacher import) reads the first sheet: columns **Roll number**, **Enrollment number**, **Full name**, **Email**, and optional **Lab group**, in any order, with headers matched ignoring case, spaces, and punctuation and aliases such as "Roll No.", "Enrolment No", "Name", and "Group"; unknown or repeated columns, values outside the roster columns, and repeated emails, roll numbers, or enrollment numbers within the file are rejected, and blank rows are skipped. CSV upload was removed; a non-`.xlsx` file is refused in the browser with a hint to export from Apple Numbers. A dry run classifies each row as `READY`, `ROLL_CONFLICT`, `ENROLLMENT_CONFLICT`, `ACCESS_CONFLICT`, `ALREADY_REGISTERED`, `PLACEMENT_CONFLICT`, `ALREADY_INVITED`, `INVITATION_CONFLICT`, or `LAB_GROUP_CONFLICT`; the lab group code is stored as `studentPlacement.labGroupId`, and an unknown code blocks the import. The commit issues exact-email student invitations (role `student` with a `studentPlacement` holding roll and enrollment numbers and their lower-cased normalized forms) and returns `linksWorkbook`, a base64 `.xlsx` (Roll number, Enrollment number, Full name, Email, Invitation link, Expires) that the panel downloads as `collegebox-private-student-invitations.xlsx`. After accepting, the student sees name, email, roll and enrollment numbers, college, program, batch, semester, domain, class, and lab group read-only at `/onboarding/invited-student`, supplies only date of birth and gender (`POST /api/v1/student-onboarding`, which copies the placement, including the enrollment number, into `studentProfile`), and becomes `APPROVED`.
- Teacher import: `POST /api/v1/teacher-invites` (administrator, recent sign-in, 300 KB body, 5 per minute) takes `{ fileBase64, dryRun, rosterConfirmed, sendEmail }` for an `.xlsx` of at most 200 KB and 100 teachers; `GET` downloads `collegebox-teacher-roster.xlsx`. `parseTeacherRoster` requires **Full name**, **Employee ID**, **Phone number** (`^\+?[0-9][0-9\s-]{7,22}$`), **Email**, and **Designation**, with aliases such as "Name", "Emp ID", and "Mobile", and rejects a repeated email or employee ID within the file. A dry run classifies each row as `READY`, `ALREADY_REGISTERED` (already a teacher member), `ALREADY_INVITED`, `ACCESS_CONFLICT` (the email is a student or administrator member, or its membership is deactivated or rejected), `INVITATION_CONFLICT` (an open invitation for another role or other details), or `EMPLOYEE_ID_CONFLICT` (another member's `staffProfile.employeeId`, compared case-insensitively including older profiles, or another open invitation). The commit issues teacher invitations carrying `staffPlacement` (`fullName`, `designation`, `employeeId`, `normalizedEmployeeId`, `phoneNumber`) and returns `linksWorkbook` (Full name, Employee ID, Designation, Phone number, Email, Invitation link, Expires), downloaded as `collegebox-private-teacher-invitations.xlsx`; a concurrent duplicate returns 409. The single-staff invite form is unchanged and remains the only way to invite administrators.
- A college may provide a nested registration payload for administration. Program domains and classes stay embedded because these arrays are bounded and read together; semesters and batches remain separate collections with stable identifiers.
- The payload can be imported by a college administrator at `/admin/setup` (`POST /api/v1/academic-catalog`), by a platform operator at `/internal/add-new-college`, or with the `db:import-catalog` CLI; the CLI also approves the college, upserts each program's duration and embedded domain/class arrays (each class may carry optional `labGroups` with `name` and `code`, at most 12, whose IDs stay stable by code), upserts its semesters, derives batch end years from duration, and sets each batch's active semester without deleting historical IDs.

## 5. Authorization and tenant isolation

MongoDB does not provide application-level Row Level Security. Therefore, every MongoDB operation is server-only and must pass through an institution-scoped repository function.

### 5.1 Roles

Current membership roles are `student`, `teacher`, and `admin`, where `admin` means institution administrator. A person has exactly one membership, and so one role, per institution (unique `institutionId` + `userId`); they may hold memberships in several institutions and switch the active one at `/get-started` (`POST /api/v1/auth/institution`). Platform administrators are not a membership role: they are listed in the global `platformOperators` collection, provisioned with `npm run db:create-platform-operator -- --email ...` after the person has signed in once.

Roles are stored in MongoDB membership documents. Firebase custom claims are not an authorization source because role changes must take effect without waiting for claim refresh.

### 5.2 Authorization helpers

Protected pages use `requireUser`, `requireOnboardedUser`, and `requireRole`. Mutation handlers independently resolve the Firebase session, active approved membership, active institution, and resource-specific offering or enrollment before writing. More granular reusable policy helpers are a follow-up refactor as the endpoint set grows.

### 5.3 Repository rules

- The active `institutionId` is resolved from an authorized membership, not trusted from a request body.
- Every tenant-owned query contains an `institutionId` predicate.
- Update and delete filters include both the document ID and `institutionId`.
- Joins performed with aggregation pipelines match `institutionId` on both sides.
- Generic `findById` helpers are prohibited for tenant-owned collections.
- The browser never queries Atlas directly through Data API, Realm, or exposed credentials.
- Platform-admin cross-tenant access uses separate audited server endpoints.
- Integration tests must attempt cross-institution reads and writes for every repository.

## 6. MongoDB data model

### 6.1 General conventions

- Domain documents use MongoDB `ObjectId`; API responses expose their string form.
- Firebase UID is stored as an opaque string only in the global `users` collection.
- Every tenant-owned document includes `institutionId` even when it can be inferred.
- Timestamps are UTC BSON dates generated by the server.
- Institution-local dates use the institution's IANA timezone; default `Asia/Kolkata`.
- Soft deactivation is used when a document is referenced by attendance history.
- Sensitive coordinate fields are isolated in a dedicated TTL collection.
- User role and onboarding state are derived from the active approved membership rather than duplicated in the global identity.

### 6.2 Collections

#### Identity and tenancy

| Collection | Important fields and constraints |
| --- | --- |
| `users` | `_id`, Firebase UID, normalized email, display name, avatar URL, active institution, account status |
| `institutions` | Name, slug, timezone, registration status, operational status; unique slug |
| `memberships` | Institution, user, role, status, bounded student profile (with optional current-semester `labGroupId` and optional `enrollmentNumber`/`normalizedEnrollmentNumber`), or bounded staff profile; unique institution/user |
| `staffInvites` | Institution, optional normalized email, one-way token hash, role (`admin`, `teacher`, or `student` with a `studentPlacement`, which may carry an optional `labGroupId` and `enrollmentNumber`/`normalizedEnrollmentNumber`, optional in the validator for older invites), expiry, creator, and acceptance metadata; one active invite per email and per student roll number |
| `institutionApplications` | Applicant user, created institution, college name, website, contact name and phone, address, status, review reason; one pending application per applicant. No new applications are accepted |
| `platformOperators` | Global list of CollegeBox operator user IDs |

Membership states are `INVITED`, `PENDING`, `APPROVED`, `REJECTED`, and `DEACTIVATED`.

#### Academic structure

| Collection | Important fields and constraints |
| --- | --- |
| `academicTerms` | Institution, program, sequence number, name, status |
| `programs` | Institution, code, name, duration in years, embedded domains with stable-ID class arrays (each class may embed up to 12 `labGroups` `{_id, name, code}`), status |
| `batches` | Institution, program, label, required start year, required end year, active term ID, status |
| `subjects` | Institution, program, code, name, status; no domain, semester, or class reference |
| `studentEnrollments` | Institution, program, term, batch, embedded domain/class IDs, optional `labGroupId` for that semester, approved student user, status |

#### Attendance

| Collection | Important fields and constraints |
| --- | --- |
| `attendanceSessions` | Institution, program/batch/term/domain/class IDs and name snapshots, subject snapshots (`subjectId`, `subjectName`, `subjectCode`; optional in the validator so pre-subject sessions stay valid, required by the API for new sessions), optional `sessionType` (`LECTURE` or `LAB`; required by the API, and sessions without it read as lectures), optional `labGroupId` and `labGroupName` snapshot (group labs only), teacher, six-digit code, state, open/close times, and teacher evidence reference |
| `attendanceRecords` | Institution, session, student, enrolment, status, check-in time, distance, verification reason, optional review fields, optional `regularizedAt` and `regularizedBy` (`STUDENT_REQUEST` or `TEACHER`), and optional `deviceHash` (SHA-256 of the check-in device token, never the raw token) |
| `regularizationRequests` | Institution, record, session, student, teacher, term, attempt (1–2), reason, status, optional decision actor/time/note, optional `groupId` shared by the requests created together, and optional `subjectId` and `sessionType`; one `PENDING` request per record; unique attempt per record |
| `locationEvidence` | Institution, session, optional attendance record, actor, evidence type, encrypted coordinates, key version, accuracy, and `expiresAt` |
| `auditEvents` | Institution, actor, action, resource type/ID, before/after values, reason, request ID, timestamp |

Session states are `OPEN`, `CLOSED`, and `CANCELLED`.

Attendance states are:

- `NOT_MARKED`
- `PRESENT_VERIFIED`
- `PRESENT_UNVERIFIED`
- `PRESENT_MANUAL`
- `ABSENT`

Regularization request states are `PENDING`, `APPROVED`, `REJECTED`, and `CLOSED`. They are presented with `REGULARIZATION_PENDING` ("Regularization pending") and `REGULARIZED` ("Regularized") entries in `attendanceStatusPresentation`; they are not attendance states.

Verification reasons are:

- `WITHIN_THRESHOLD`
- `OUTSIDE_THRESHOLD`
- `TEACHER_ACCURACY_LOW`
- `STUDENT_ACCURACY_LOW`
- `TEACHER_LOCATION_UNAVAILABLE`
- `STUDENT_LOCATION_UNAVAILABLE`
- `MANUAL_DEVICE_FAILURE`
- `MANUAL_CONNECTIVITY_FAILURE`
- `MANUAL_ACCESSIBILITY_NEED`
- `MANUAL_OTHER`
- `SHARED_DEVICE` (another student already checked in to the session from the same browser; always `PRESENT_UNVERIFIED`)

#### Operations

| Collection | Important fields and constraints |
| --- | --- |
| `rateLimitBuckets` | SHA-256 key of route, caller, and minute window; hit count; TTL `expiresAt` |
| `emailOutbox` | Institution, invite or application reference, encrypted payload, status, attempts, next attempt, lease, provider message ID, TTL `expiresAt` |

The schema has 18 collections. It intentionally does not provision idempotency receipts, `schemaMigrations`, notification jobs, export jobs, monitoring events, or application-log collections; these are introduced only with their owning flows.

### 6.3 Indexes

The index setup script (`npm run db:schema`) is idempotent and runs during deployment. `lib/db/schema.ts` defines 54 managed indexes; the most important are:

- Unique `users.firebaseUid`.
- Unique normalized `users.email`.
- Unique `institutions.slug`.
- Compound `(registrationStatus, status, name)` on `institutions` for student search.
- Unique `(institutionId, userId)` on `memberships`.
- Partial unique `(institutionId, studentProfile.normalizedRollNumber)` and `(institutionId, studentProfile.normalizedEnrollmentNumber)` (where the enrollment number is a string) on student memberships; partial unique `(institutionId, staffProfile.normalizedEmployeeId)` on staff memberships.
- Unique `(institutionId, normalizedName)` on `programs`; unique `(institutionId, programId, code)` on `subjects` so codes may overlap between programs.
- Unique `(institutionId, programId, sequenceNumber)` on `academicTerms`.
- Unique `(institutionId, programId, startYear, endYear)` on `batches`.
- Unique `(institutionId, termId, userId)` on `studentEnrollments`; compound `(institutionId, termId, batchId, classId, labGroupId)` for group-lab rosters and lab-group pages.
- Partial unique `(code, state)` for documents whose state is `OPEN`.
- Partial unique `openSlotKey` on `OPEN` sessions (one open session per program, batch, term, class, and lab group, where lectures and whole-class labs share the slot `class`). It backs up the start-time rules in §7.1 (one open session per teacher, and one per class except labs for different lab groups). Also partial unique `(institutionId, teacherId, requestKey)` for start retries.
- `closesAt` on `attendanceSessions` for the finalization job.
- Partial unique active `staffInvites` per `(institutionId, normalizedEmail)` and per `(institutionId, studentPlacement.normalizedRollNumber)` and `(institutionId, studentPlacement.normalizedEnrollmentNumber)` and `(institutionId, staffPlacement.normalizedEmployeeId)`; unique `tokenHash`.
- Unique `platformOperators.userId`; partial unique pending `institutionApplications.applicantUserId`; unique `institutionApplications.institutionId`.
- Unique `rateLimitBuckets.key` and unique `emailOutbox.providerMessageId` when present.
- Unique `(institutionId, sessionId, studentId)` on `attendanceRecords`.
- Compound `(institutionId, sessionId, status)` for roster reads; partial `(institutionId, sessionId, deviceHash)` where `deviceHash` is a string, for the same-phone check.
- Partial unique `(institutionId, recordId)` on `PENDING` regularization requests and unique `(institutionId, recordId, attempt)`; compound `(institutionId, teacherId, status, createdAt desc)` for the teacher queue, `(institutionId, studentId, createdAt desc)` for student history, and `(institutionId, groupId)` for subject-wise request groups.
- Compound `(institutionId, programId, batchId, termId, classId, openedAt desc)` for exact-class session history.
- Compound `(institutionId, subjectId, openedAt desc)` on `attendanceSessions` for subject-filtered reports.
- Compound `(institutionId, resourceType, resourceId, createdAt desc)` on `auditEvents`.
- TTL indexes with `expireAfterSeconds: 0` on `locationEvidence.expiresAt`, `rateLimitBuckets.expiresAt`, and `emailOutbox.expiresAt`.

### 6.4 Collection validation

All 18 active collections use strict MongoDB `$jsonSchema` validators with `validationAction = error`. They enforce declared fields, required identifiers, embedded domain/class shapes, known enum values, BSON date types, and the versioned AES-256-GCM location envelope. Validation failures are application errors and are never silently bypassed. Cross-collection parent relationships remain application-validated because MongoDB JSON Schema does not provide foreign keys.

## 7. Attendance protocol

### 7.1 Session start transaction

The server performs the following inside a MongoDB transaction:

1. Verify the Firebase session and active teacher membership, and require an `Idempotency-Key` header containing a UUID. A replay with the same key returns the already-created session.
2. Lazily finalize the college's sessions that are past `closesAt`, then reload the selected program, batch, semester, class, and subject inside the teacher's institution; require the semester to equal the batch's active semester and the subject to be an `ACTIVE` subject of the same program (otherwise `409`). Require `sessionType` (`LECTURE` or `LAB`; `400` when missing). An optional `labGroupId` is allowed only for labs (`400` for a lecture) and must be a lab group embedded in the selected class (`409` otherwise). An idempotent replay must match the original program, batch, semester, class, subject, type, lab group, and window.
3. Validate a window from one to 15 minutes.
4. Require valid teacher location evidence, or a `manualReason` when location is unavailable (`locationMode = MANUAL`, no teacher evidence).
5. Generate a random six-digit code (`crypto.randomInt`) that is unique among open sessions.
6. Insert encrypted teacher evidence (when present) and the `OPEN` session, with its `subjectId`, `subjectName`, and `subjectCode` snapshots, `sessionType`, `labGroupId` and `labGroupName` (group labs only), and its `openSlotKey` (`institution:program:batch:term:class:<labGroupId or "class">`). Before inserting, the transaction writes to the teacher's membership and the batch, so concurrent starts for the same teacher or batch conflict and retry, then checks open, unexpired sessions with `findSessionConflict` (`lib/domain/session-conflicts.ts`): the teacher may hold no other open session (`TEACHER_BUSY`, response includes `openSessionId`), and the class may hold none unless both are labs of different groups (`CLASS_BUSY`, naming the other teacher and closing time). Both return `409` with `reason`; a concurrent retry of the same request returns the session it created.
7. Snapshot students whose approved membership and approved enrollment both exactly match the program, batch, semester, domain, and class into `attendanceRecords` with `NOT_MARKED`. For a group lab, only enrollments of the current semester whose `labGroupId` equals the session's group are included; lectures and whole-class labs include the whole class.
8. Insert an append-only session-start audit event.

The roster snapshot never changes when a student later joins, changes class, or is deactivated.

### 7.2 Location capture

Teacher start and student check-in both use `captureBestLocation` (`lib/location/capture.ts`), which calls the browser `navigator.geolocation.watchPosition` from HTTPS with:

- `enableHighAccuracy: true`
- `maximumAge: 0`
- An overall limit of 8 seconds (`maxWaitMs: 8000`)

The first fix is often coarse indoors, so the browser keeps the most accurate reading received in that window and stops early once a reading is accurate to 15 metres or better. It fails only if no reading arrives. The teacher start screen shows live "Improving accuracy · ±X m" progress.

The request includes latitude, longitude, reported accuracy in metres, and browser capture time. The server validates latitude/longitude ranges, accuracy up to 100 km, and a `capturedAt` within two minutes of server time, and assigns its own receipt time.

The teacher may retry location capture before starting. If location remains unavailable, the teacher may start a manual session with a reason; every student check-in in that session becomes `PRESENT_UNVERIFIED` with `TEACHER_LOCATION_UNAVAILABLE`. Teacher accuracy greater than 50 metres is retained as evidence and causes student submissions to be classified as unverified; the start screen warns that students cannot be verified and offers **Capture again**, but the teacher may still start (check-ins then go to review) or use manual mode. If the student's location fails, the check-in page offers **Submit for teacher review**, which submits a `null` location.

### 7.3 Classroom code

- A session owns one random six-digit code, fixed for the whole window (one to 15 minutes, default five).
- A partial unique index prevents two open sessions from sharing a code.
- The teacher page displays the code from the authorized session response and a QR code encoding `<origin>/student/check-in?code=XXXXXX`. Students scan it with the phone camera app; an in-app scanner is Planned.
- A code is invalid at or after the session's `closesAt`, regardless of stored session state.
- Rotating HMAC codes and per-student code-attempt rate limits are Planned (post-MVP hardening); code lookups are currently limited per caller by the route rate limits in §8.7.

### 7.4 Proximity calculation

The API calculates distance using the Haversine formula and an Earth radius of `6,371,000` metres. Rounding the stored distance to one decimal place is Planned; distance is currently stored unrounded.

```text
if teacher location exists
and student location exists
and teacher accuracy <= 50 m   (LOCATION_ACCURACY_LIMIT_METRES)
and student accuracy <= 50 m
and distance <= 30 m           (PROXIMITY_THRESHOLD_METRES)
then PRESENT_VERIFIED
else PRESENT_UNVERIFIED
```

Exactly 50.0 metres passes the accuracy boundary and exactly 30.0 metres passes the distance boundary. The accuracy limit is wider than the distance threshold because indoor phone and laptop readings are commonly accurate to only 20–50 metres; a stricter 30-metre accuracy limit sent nearby students (for example 4.5 metres apart with a 35-metre teacher reading) to review. The result is presented as an estimate and not as proof that location spoofing did not occur.

### 7.5 Student check-in

The server:

1. Verifies the Firebase session and approved student membership.
2. Loads the open session by active institution and six-digit code.
3. Rejects the request if server time is outside the session window.
4. Confirms the approved membership and approved enrollment exactly match the session's program, batch, semester, domain, and class.
5. Confirms the student was included in the roster snapshot and the record is still `NOT_MARKED`.
6. Validates and classifies optional location evidence.
7. Encrypts precise coordinates when present.
8. Reads the `cb_device` cookie, or creates a new token (32 random bytes, base64url) when it is missing or malformed, and computes `deviceHash = SHA-256("collegebox-device:" + token)` (`lib/security/device.ts`).
9. Inside the transaction, which first claims the open session and so serializes check-ins for it, looks for another student's record in the same session with the same `deviceHash`. If one exists, the result becomes `PRESENT_UNVERIFIED` with reason `SHARED_DEVICE` (the distance is kept); the first student's record is unchanged.
10. Conditionally updates the tenant-scoped attendance record from `NOT_MARKED`, storing `deviceHash`.
11. Inserts location evidence and an audit event in the same transaction.
12. On a new token, sets the `cb_device` cookie on the response: `HttpOnly`, `SameSite=Lax`, `Secure` in production, path `/`, 400-day lifetime.

The raw token is never stored. The session roster returns `sharedWith` on `SHARED_DEVICE` rows (the roll numbers of the other students who checked in from the same device), shown as "Same phone as <roll>"; the hash itself is never returned. The token is not tied to an account, and a private window, cleared cookies, or another browser produces a new one, so the check catches casual proxying, not determined cheating. The privacy page describes it under "Device check".

The unique roster index and conditional update from `NOT_MARKED` allow only one accepted result; check-ins do not use an `Idempotency-Key`. A valid code with unavailable student location creates `PRESENT_UNVERIFIED`. An invalid or expired code creates no attendance mutation.

### 7.6 Session finalization

- `finalizeSession` (`lib/data/session-lifecycle.ts`) changes an `OPEN` session to `CLOSED`, converts remaining `NOT_MARKED` records to `ABSENT` with reason `NO_CHECK_IN`, and writes an audit event in one idempotent transaction.
- It runs when the teacher selects **Close attendance**; from the protected `GET /api/v1/cron/finalize-sessions` job (bearer `CRON_SECRET`, up to 100 due sessions per call, returns `hasMore`), called every minute by the scheduler; and lazily on authorized reads (session `GET`, exports, and session start).
- Check-ins always compare server time directly with `closesAt`, so an expired session cannot accept attendance even if it has not yet been finalized.

### 7.7 Review and regularization

- `canReviewAttendance` (`lib/domain/access-policy.ts`) decides who may change a record: an institution administrator may change any record; a teacher may change records of sessions they conducted while the session's `termId` is still the batch's `activeTermId`. The former seven-day teacher window has been removed. The session `GET` returns a server-computed `canEdit` flag, and the live roster shows its edit button only when it is true.
- `PATCH /api/v1/attendance-records/{id}` lets an allowed user change a record to `PRESENT_MANUAL` or `ABSENT` with a free-text reason of 2–200 characters.
- The update is conditional on the record's `updatedAt` as read by the server (optimistic concurrency), so a concurrent change is not silently overwritten.
- Administrator changes require a sign-in within the last 30 minutes.
- The attendance update and audit event commit in one MongoDB transaction. The same transaction sets any `PENDING` regularization request for the record to `CLOSED` (decision note "Closed by a direct attendance review."). Marking a record `PRESENT_MANUAL` on a `CLOSED` session is a teacher regularization: it sets `regularizedAt` and `regularizedBy: "TEACHER"`. Any other change removes `regularizedAt` and `regularizedBy`.
- **Live roster quick marks.** `POST /api/v1/sessions/{id}/mark-present` with `{ recordIds (1–500), reason? (2–200, default "Confirmed by teacher in class.") }` sets the session's `NOT_MARKED`, `ABSENT` and `PRESENT_UNVERIFIED` records to `PRESENT_MANUAL` in one transaction (already-present records are left alone, so repeats return `{ marked: 0 }`), under the same `canReviewAttendance` rule as a single review. After the session closed it also sets `regularizedAt` and `regularizedBy: "TEACHER"`. It closes `PENDING` requests for those records and writes one `ATTENDANCE_RECORD_UPDATED` audit event per record. The roster shows quick marks immediately and sends them after a 6-second Undo window, or with `keepalive` on `pagehide`/unmount.
- **Check-in by session.** `POST /api/v1/check-ins` takes exactly one of `code` or `sessionId` (`400` for both or neither); `GET /api/v1/check-ins?session=` looks a session up the same way. A `sessionId` check-in is refused with `403` and `code: "CODE_REQUIRED"` when the session's `requireCode` is true. `PATCH /api/v1/sessions/{id}` accepts `{ action: "requireCode", value }` from the session's teacher or an administrator while it is open, audited as `SESSION_CODE_REQUIREMENT_CHANGED`; `POST /api/v1/sessions` accepts `requireCode` (default false). `GET /api/v1/check-ins/live` returns the signed-in student's open, unexpired sessions where their record is still `NOT_MARKED`. The check-in response adds `standing` (`checkInStanding`, `lib/data/check-in-standing.ts`): the student's present/total in that subject and type for the session's semester, over closed sessions plus this check-in, with the college minimum.
- **Low attendance.** `buildShortageList` (`lib/domain/class-reports.ts`) turns a class semester report into rows for students below the minimum in any subject and type or overall, with `mustAttend` from `attendanceBuffer`. `GET /api/v1/reports/low-attendance?class=&format=xlsx` (teachers and administrators) returns `404` when nobody is short and audits each download as `LOW_ATTENDANCE_EXPORTED`.
- **Student quick look.** `GET /api/v1/sessions/{id}/students/{studentId}` (the session's teacher or an administrator; the student must be on the roster) returns present/total, percentage, awaiting-review count and the college minimum for the session's class, subject and type in its semester, plus the last five closed classes of it. `getTeacherToday` (`lib/data/live.ts`) lists the teacher's non-cancelled sessions opened today in the college's timezone with present and total counts.
- **Attendance notifications.** `public/sw.js` handles `push` (shows the notification with `/icon/192` and the monochrome `/push-badge`, tagged per session) and `notificationclick`: it focuses an existing CollegeBox window first (Android only allows focusing briefly after the tap), then navigates it to the payload's URL, or posts `collegebox:open` for a page it does not control (`DeviceReporter` then navigates); with no window, or when focusing is refused, it opens a new one. It caches nothing; `/sw.js` is served with `Cache-Control: no-store`, registered with `updateViaCache: "none"` and updated on every signed-in page load, so fixes reach phones on their next visit. `lib/push/service-worker.test.ts` runs the worker against fake windows. `POST /api/v1/devices` upserts the caller's `userDevices` record for (user, device-cookie hash) with the coarse device facts and, when sent, the push subscription (`push: null` turns notifications off); subscription endpoints must be on Google FCM, Apple, Mozilla or Microsoft push hosts (`isPushServiceEndpoint`), and an endpoint is moved off any other record. `GET /api/v1/devices` returns the VAPID public key (or null when notifications are not configured) and whether this device is subscribed; `POST /api/v1/devices/test` sends a test to the caller's device. After `POST /api/v1/sessions` succeeds, `after()` runs `notifySessionOpened` (`lib/push/send.ts`): it sends to subscribed student devices whose record in the session is `NOT_MARKED`, with TTL equal to the seconds left in the window, `urgency: high` and `topic` the session id, 10 at a time; 404/410 responses clear the subscription; the counts are audited as `SESSION_NOTIFICATIONS_SENT`. Configuration: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, optional `VAPID_SUBJECT` (site address or mailto:; defaults to `APP_BASE_URL`). `DeviceReporter` refreshes the device record from the signed-in app at most daily or when the facts change.
- **College attendance minimum.** `PATCH /api/v1/institution-settings` with `{ minimumAttendancePercent }` (whole number 1–100; administrators only, recent sign-in required) updates `institutions.minimumAttendancePercent` and audits `ATTENDANCE_MINIMUM_UPDATED` with before and after values. `attendanceBuffer` (`lib/domain/attendance-buffer.ts`) computes, with whole-number maths, how many more classes a student can miss (`floor((100·present − minimum·total) / minimum)`) or must attend in a row (`ceil((minimum·total − 100·present) / (100 − minimum))`); at a 100% minimum a shortfall is unreachable.
- **Teacher regularization.** `POST /api/v1/attendance-records/regularize` with `{ recordIds (1–200), reason (2–160) }` marks several records present at once. Every record must belong to a `CLOSED` session that `canReviewAttendance` allows (`403` "You can only regularize closed sessions you took in the current semester." otherwise) and be `ABSENT` or `PRESENT_UNVERIFIED` (`409` otherwise). One transaction sets each record to `PRESENT_MANUAL` with reason `Regularized by teacher: <reason>`, `reviewedBy`, `reviewedAt`, `regularizedAt`, and `regularizedBy: "TEACHER"`; the update is conditional on the status, and a record that changed meanwhile aborts the whole transaction with `409`. The same transaction closes any `PENDING` student request for those records and writes one `ATTENDANCE_REGULARIZED_BY_TEACHER` audit event per record. The **Mark present** tab of `/teacher/requests` builds its list with `getRegularizableRecords` (`lib/data/teacher-register.ts`): the teacher's own sessions of one class, subject, type, and lab group in the batch's active semester, with their `ABSENT` and `PRESENT_UNVERIFIED` records grouped by student.
- **Student requests.** `POST /api/v1/regularization-requests` accepts `{ recordIds: string[] (1–60), reason, splitBySubject? }`, or the legacy `{ recordId, reason }` still used by `/student/history`; the reason is 10–500 characters. All records must be the student's own. Without `splitBySubject` they must come from sessions of one subject and one type (`409` "Request one subject at a time (lectures and labs separately)."); with `splitBySubject: true` (sent by `/student/regularize`) the records are grouped by subject and type and each group gets its own `groupId`, all in the same transaction, and the `201` response adds `groups` (`groupId`, `subject`, `sessionType`, `requested`). `canRequestRegularization` (`lib/domain/regularization.ts`) allows each record only when it is `ABSENT`, the session is `CLOSED`, the session `termId` equals the student's current membership `studentProfile.termId`, no request for the record is `PENDING` or `APPROVED`, and fewer than two attempts exist (`REJECTED` and `CLOSED` requests each use an attempt). There is no day limit. The request is all-or-nothing: if any record is ineligible, nothing is created and the `409` response lists `failures` (`recordId`, `error`). Otherwise one transaction inserts one `regularizationRequests` document per record, all sharing a new `groupId` and carrying `subjectId` and `sessionType`, plus one `REGULARIZATION_REQUESTED` audit event per document. The per-record limit of two attempts is unchanged.
- The student dashboard's semester table (`lib/data/student-report.ts`) has one row per subject and type; rows with eligible absences show **Regularize (n)**, a link to `/student/regularize?subject=<name>|<type>`. That page loads `getStudentSemesterClasses` (`lib/data/student-classes.ts`): every closed session of the current semester the student was rostered for, with its local date (college timezone), time, subject, type, lab group, teacher, a display status and `requestable` from `canRequestRegularization`. Filtering by date and subject happens in the browser; the selection is sent once with `splitBySubject: true`.
- **Teacher decisions.** Only the session's teacher (`request.teacherId = session.teacherId`) with an approved teacher membership decides. The **Student requests** tab of `/teacher/requests` shows one card per `groupId` with a checkbox per session. `POST /api/v1/regularization-requests/decide` with `{ approve: ids[], reject: ids[], note? }` (each list at most 60; a note of 2–200 characters is required when anything is rejected) decides several requests in one transaction; it returns `403` if any request belongs to another teacher and `409` if a request was already decided or its record changed. The single `PATCH /api/v1/regularization-requests/{id}` still exists. Both share `applyRegularizationDecision` (`lib/data/regularization-decisions.ts`): approval sets the request to `APPROVED` with `decidedBy`, `decidedAt`, and `decisionNote`, and the record, only if still `ABSENT`, to `PRESENT_MANUAL` with reason `Regularized: <student reason>` (at most 200 characters), `reviewedBy`, `reviewedAt`, `regularizedAt`, and `regularizedBy: "STUDENT_REQUEST"`, writing `REGULARIZATION_APPROVED` and `ATTENDANCE_RECORD_UPDATED`; rejection sets the request to `REJECTED`, leaves the record unchanged, and writes `REGULARIZATION_REJECTED`.
- Percentages need no special handling because `PRESENT_MANUAL` already counts as present.
- Administrator decisions on regularization requests, student withdrawal, and email notifications are Planned — see [Corrections plan](CORRECTIONS_PLAN.md).

### 7.8 Lab groups

- `lib/domain/lab-groups.ts` holds the lab-group rules. A class embeds at most 12 `labGroups` (`{_id, name, code}`), codes unique within the class.
- `POST /api/v1/lab-groups` (administrator, recent sign-in) takes `programId`, `batchId`, and `classId` (the semester is always the batch's active semester) and an `action`: `saveGroups` adds, renames, or removes groups (removing a group used by any enrollment or session is refused) and writes `LAB_GROUPS_UPDATED`; `assign` sets `labGroupId` (or `null`) for up to 500 students; `autoSplit` splits the class's students evenly by roll number (60 → 20/20/20, 61 → 21/20/20). `assign` and `autoSplit` update both the student's `studentEnrollments` row for the semester and `memberships.studentProfile.labGroupId`, and write `LAB_GROUP_ASSIGNED`.
- The administrator page is `/admin/academics/lab-groups`, linked as **Lab groups** from Academics.
- The roster sheet's **Lab group** column and the catalog import's per-class `labGroups` (§4.4) are the other ways to set groups. Semester advancement (`POST /api/v1/batches/{id}/advance`) copies each student's `labGroupId` into the new-term enrollment.
- **Lab totals.** A student's lab total for a subject is the number of finalized records they have in that subject's lab sessions, that is, the labs they were rostered for (their own group's labs and whole-class labs). There is no division by the number of groups, so unequal group counts (for example G1 8 labs, G3 7 labs), make-up labs, mid-semester group changes, and whole-class labs all give each student the correct denominator. The class semester report and its Excel details show the labs held per group for each lab subject (for example "held: G1 8 · G2 8 · G3 7").

## 8. HTTP API

### 8.1 Conventions

- Base path: `/api/v1` (plus unauthenticated `GET /api/health`).
- Protected routes use the Firebase session cookie.
- JSON bodies use camelCase and are validated with Zod.
- Domain IDs are opaque strings.
- Times use ISO 8601 in API payloads and BSON dates internally.
- Every route is wrapped in `withApiGuard` (`lib/security/api-guard.ts`), which:
  - Requires mutation `Origin` to equal the `APP_BASE_URL` origin (or the request origin when unset) and rejects `Sec-Fetch-Site: cross-site`; there is no CSRF token.
  - Requires `application/json` for `POST`/`PATCH`/`PUT` and limits bodies to 32 KB by default; a route may raise this with the `maxBodyBytes` option (the student and teacher roster imports allow 300 KB).
  - Applies per-route MongoDB fixed-window (one-minute) rate limits keyed by user ID, else the forwarded IP (`x-vercel-forwarded-for` on Vercel, `x-forwarded-for` only when `TRUST_PROXY=true`), else a shared `anonymous` bucket; excess requests get `429` with `Retry-After`.
  - Optionally requires a recent (30-minute) sign-in for administrator and platform-operator actions.
  - Sets `Cache-Control: private, no-store` and maps duplicate-key errors to `409` and unexpected errors to `503`.
- Session start requires `Idempotency-Key`; other mutations do not.
- Successful responses return route-specific JSON. Errors return `{ "error": "message" }`, sometimes with route-specific fields.

Planned: a uniform envelope and cursor pagination (25 default, 100 maximum) as below.

Planned success response:

```json
{
  "data": {},
  "meta": { "requestId": "uuid" }
}
```

Planned error response:

```json
{
  "error": {
    "code": "SESSION_CLOSED",
    "message": "This attendance session is closed.",
    "requestId": "uuid",
    "fieldErrors": {}
  }
}
```

### 8.2 Authentication endpoints

- `POST /auth/session` — exchange a fresh Firebase ID token for a session cookie.
- `DELETE /auth/session` — revoke local session cookie.
- `GET /auth/me` — return the active user and approved memberships.
- `POST /auth/institution` — switch the active institution.

### 8.3 Institution and membership endpoints

- `POST /api/v1/institution-applications/{id}/review` — platform operator, for applications already pending; `decision` `approve` or `reject`, `reason`, `sendEmail`. The rejection email no longer links to a status page. (`POST /api/v1/institution-applications` was removed.)
- `POST /api/v1/internal/colleges` — platform operator creates a college, catalog, and first-admin link.
- `POST /api/v1/staff-invites` — a `studentPlacement` requires `fullName`, `rollNumber`, `enrollmentNumber`, and catalog IDs.
- `DELETE /api/v1/staff-invites/{inviteId}`
- `POST /api/v1/staff-invites/{inviteId}/resend`
- `POST /api/v1/staff-invites/bulk` — admin (recent sign-in, 10/min); `{ action: "resend" | "revoke", ids (1–100), sendEmail }`. Resend gives open invitations a new link and emails accepted-but-unfinished people a profile reminder (email only); revoke closes open invitations. Each invitation that can't take the action, or was emailed less than a minute ago, is returned in `skipped` with a reason instead of failing the batch. A resend without email returns `linksWorkbook`, a base64 .xlsx of Email, Role, Invitation link and Expires. Single and bulk actions share `lib/data/invite-actions.ts`.
- `POST /api/v1/staff-invites/accept` and `POST /api/v1/staff-invites/{inviteId}/accept`
- `POST /api/v1/staff-onboarding`
- `PATCH /api/v1/staff-memberships/{membershipId}` — `approve`, `reject`, `deactivate`, or `reactivate`.
- `GET /api/v1/student-invites` — administrator downloads the Excel roster template.
- `POST /api/v1/student-invites` — Excel roster (`fileBase64`) dry run and invitation issue (returns `linksWorkbook`).
- `POST /api/v1/student-onboarding`
- `GET /api/v1/teacher-invites` — administrator downloads the Excel teacher template.
- `POST /api/v1/teacher-invites` — Excel teacher sheet (`fileBase64`) dry run and invitation issue (returns `linksWorkbook`).
- `GET /api/v1/cron/send-emails` (bearer `CRON_SECRET`) and `POST /api/v1/email/webhook` (Svix-signed).

Creating an invite returns a copyable URL exactly once and, when email is configured, also queues an email. The raw token is never stored.

### 8.4 Academic endpoints

- `POST /api/v1/academic-catalog` — administrator bulk import of the nested catalog.
- `POST /api/v1/batches/{id}/advance` — move a batch to the next semester only; rejected while the batch has an `OPEN` session; inserts new-term enrollments (copying each student's `labGroupId`), updates current student profiles, moves the batch's `ACTIVE` student invitations (`studentPlacement.termId`) to the new semester, and writes an audit event (with `invitesMoved`). Returns `advanced`, `invitesMoved` and `termName`.
- `POST /api/v1/batches/advance` — admin (recent sign-in, 5/min); `{ batchIds (1–50), dryRun }`. A dry run returns each batch's current and next semester, student and open-invitation counts, and its `blocker` (final semester, an open session, conflicting placements, or an existing next-semester enrollment). The real run advances each batch in its own transaction with the same logic (`lib/data/batch-advance.ts`) and returns per-batch `ADVANCED` or `SKIPPED` results with reasons.
- `POST /api/v1/lab-groups` — administrator (recent sign-in) lab-group management with `action` `saveGroups`, `assign`, or `autoSplit` (§7.8).
- CRUD endpoints for terms, programs with embedded domains/classes, batches, and subjects are Planned.

Delete operations will deactivate entities that already have attendance history.

### 8.5 Attendance endpoints

Current MVP endpoints:

- `POST /sessions` — start a teacher session; `subjectId` is required (`400` "Choose the subject for this session." when missing, `409` when it is not an `ACTIVE` subject of the same program in the same college); `sessionType` `LECTURE` or `LAB` is required (`400` when missing); optional `labGroupId` for labs only (`409` when it is not a group of the class).
- `GET /sessions/{sessionId}` — read the authorized session and roster.
- `PATCH /sessions/{sessionId}` — close the session.
- `GET /cron/finalize-sessions` — finalize due sessions (bearer `CRON_SECRET`).
- `GET /check-ins?code=...` — preview an eligible open session.
- `POST /check-ins` — submit a student check-in; sets the `cb_device` cookie on the first check-in from a browser (§7.5).
- `PATCH /attendance-records/{recordId}` — manually review a record (§7.7).
- `POST /attendance-records/regularize` — a teacher marks several records of their own current-semester sessions present, body `{ recordIds, reason }` (at most 200 records; reason 2–160 characters); `403` for other teachers' sessions or past semesters, `409` if a record is no longer absent or awaiting review.
- `GET /regularization-requests` — the calling teacher's pending regularization count, `{ "pending": n }`.
- `POST /regularization-requests` — a student requests regularization, body `{ recordIds, reason }` (1–60 records of one subject and type) or the legacy `{ recordId, reason }` (reason 10–500 characters); returns `201 { groupId, requested, status: "PENDING" }`, or `409` with a message (and `failures` per record) when a record is ineligible or the records mix subjects or types.
- `PATCH /regularization-requests/{requestId}` — the session's teacher decides, body `{ decision: "approve" | "reject", note? }` (note 2–200 characters, required for reject); returns `403` for other teachers, `404` for unknown or other-college requests, and `409` if already decided or the record is no longer `ABSENT`.
- `POST /regularization-requests/decide` — the session's teacher decides several requests in one transaction, body `{ approve: ids[], reject: ids[], note? }` (note 2–200 characters, required when rejecting); `403` if any request is not the teacher's own, `409` if a record changed.

Manual mode uses `POST /sessions` with `location: null` and a `manualReason`. Rotating-code and paginated roster endpoints are Planned. The session `GET` response includes `canEdit`, `sessionType`, and `labGroupName`, and its roster includes a `regularized` flag and, on `SHARED_DEVICE` rows, `sharedWith` (roll numbers of the other students who checked in from the same device).

Session start request:

```json
{
  "programId": "object-id",
  "batchId": "object-id",
  "termId": "object-id",
  "classId": "object-id",
  "subjectId": "object-id",
  "sessionType": "LAB",
  "labGroupId": "object-id",
  "durationMinutes": 5,
  "location": {
    "latitude": 28.6139,
    "longitude": 77.209,
    "accuracyMetres": 18.4,
    "capturedAt": "2026-08-25T04:30:00.000Z"
  }
}
```

Student check-in request:

```json
{
  "code": "482913",
  "location": {
    "latitude": 28.614,
    "longitude": 77.2091,
    "accuracyMetres": 12.2,
    "capturedAt": "2026-08-25T04:31:07.000Z"
  }
}
```

`location` may be `null`, producing an unverified result after valid code verification. For session start, `location` may be `null` only when `manualReason` (2–200 characters) is supplied, and the request must carry an `Idempotency-Key: <uuid>` header.

### 8.6 Dashboard and export endpoints

- `GET /api/v1/exports/attendance?format=xlsx&view=detail|summary&programId=&batchId=&termId=&classId=&subjectId=&sessionId=&from=&to=&status=&student=` — `format` defaults to `xlsx`.
- `GET /api/v1/reports/student-semester?termId=&format=xlsx` — students only (`403` otherwise); always the signed-in student's own records; `404` for a semester the student was never enrolled in.
- `GET /api/v1/reports/register?class=<programId.batchId.termId.classId.subjectId.sessionType.labGroupId|class>&from=&to=&format=xlsx` — teachers only, scoped to the teacher's own sessions for that class, subject, type, and lab group.
- `GET /api/v1/reports/class-semester?class=<programId.batchId.termId.classId>&format=xlsx` — an approved teacher or administrator of that college (`403` for students or staff of another college); `404` when the class has no closed sessions in that semester; every download writes a `CLASS_REPORT_EXPORTED` audit event.

Every download endpoint returns Excel only. `format` defaults to `xlsx`; any other value, including `pdf` or `csv`, returns `400` "Downloads are available as Excel (xlsx) only."

Dashboards compute their figures in server components through `lib/data/live.ts`; separate `/student|teacher|admin/attendance-summary` endpoints are Planned.

The export route validates every filter and authorizes student, teacher, or institution scope before applying it. XLSX streams from a MongoDB cursor with no row cap. Spreadsheet cells that start with formula characters are neutralized. Dates use the institution timezone. The `detail` view includes a Subject column ("Name (CODE)") after Class, followed by Type (Lecture or Lab) and Lab group. The `summary` view is grouped per student per subject and type and returns Subject, Type, Classes held, Present, Absent, Awaiting review (counted absent), and Attendance %, so it produces per-subject percentages. The teacher session page has only **Excel summary** for that session; the student dashboard has only **Download Excel**, `/teacher/reports` offers **Excel register** and **Excel report**, and administrator `/reports` has only the Excel button. The student history page has no download; it links back to the semester report on `/student`. The report preview and download links use the same filter object. No export file or public download link is stored.

The report routes share `lib/data/report-files.ts`, which builds Excel workbooks only: each file has the full table and a "Report details" sheet whose first row is "Report" with the report title. Printing is done from Excel.

- **Student semester report** — the same Subject, Type, Present, Total classes, and Attendance table as `/student` (one row per subject and type), with an Overall row, plus the student's name, roll number, program, batch, class, semester, and awaiting-review count.
- **Class register** (`lib/data/teacher-register.ts`, `lib/domain/class-reports.ts`) — Excel sheet "Register": Roll number, Student, one column per class date/time (college timezone), then Present, Total classes, and Attendance %. Cells are `P` (present: verified, manual, or regularized), `A` (absent), `R` (awaiting review, counted absent), and `–` (not on the roster for that session). Report details include the teacher, classes held, and the legend.
- **Class semester report** — Excel sheet "Semester summary": Roll number, Student, one "present/total" column per subject and type ("Name (CODE) · Lecture" or "· Lab"; "–" if the student had no classes of it), then Overall present, Overall total, and Attendance %; report details list each subject and type with its code, number of classes (for labs, per group, for example "held: G1 8 · G2 8 · G3 7"), and teacher(s), and note that each student's lab total counts only their group's labs.

The teacher reports page (`/teacher/reports`) builds register options per subject, type, and lab group from the teacher's own closed sessions and class-semester options from any class and semester in the college with closed sessions; teachers who open `/reports` are redirected there. Administrators keep the filter-based `/reports`.

### 8.7 Rate limits

Implemented limits are per caller per route per minute, stored in `rateLimitBuckets` with atomic `$inc`, TTL expiry, and SHA-256-hashed keys. Routes without an explicit limit default to 60.

| Action | Limit |
| --- | --- |
| Check-in code preview (`GET /check-ins`) | 30 per minute |
| Check-in submissions | 15 per minute |
| Session starts | 15 per minute |
| Sign-in (`POST /auth/session`) | 10 per minute |
| Staff invite creation | 15 per minute |
| Invite resend, student and teacher roster import, catalog import, batch advance | 5 per minute |
| Export downloads (`/exports/attendance`) | 10 per minute |
| Report downloads (`/reports/student-semester`, `/reports/register`, `/reports/class-semester`) | 20 per minute |
| Attendance record review | 120 per minute |
| Teacher regularization (`POST /attendance-records/regularize`) | 30 per minute |
| Regularization request creation | 10 per minute |
| Regularization decisions (`PATCH /regularization-requests/{id}` 120, `POST /regularization-requests/decide` 60) | 120 / 60 per minute |
| Lab-group management (`POST /lab-groups`) | 30 per minute |
| Rotating-code validation | Planned with that feature |

## 9. Reporting and exports

### 9.1 Attendance calculation

```text
total = count(every finalized record: status != NOT_MARKED)
present = count(PRESENT_VERIFIED, PRESENT_MANUAL)
absent = total - present          # includes PRESENT_UNVERIFIED
pendingReview = count(PRESENT_UNVERIFIED)
percentage = present / total * 100
```

- `countAttendance` and `attendanceRate` (`lib/domain/reports.ts`) implement the rule for exports and reports; the dashboard aggregation in `lib/data/live.ts` applies the same rule.
- `PRESENT_MANUAL` includes regularized records.
- Lectures and labs are counted separately per subject; sessions without `sessionType` count as lectures. A lab total is the student's own finalized lab records, with no division by the number of groups (§7.8).
- `total` (classes held) is the student's finalized records, that is, sessions they were on the roster for; late joiners are not penalised for earlier sessions.
- Check-ins awaiting teacher review (`PRESENT_UNVERIFIED`) count as absent until approved and are also reported separately as awaiting review.
- Open sessions (`NOT_MARKED`) are not counted.
- When `total = 0`, percentage is `null`, not zero.
- The UI rounds percentage to one decimal place.
- Exports include present and total counts so results can be reproduced.

### 9.2 Aggregation pipelines

- Student reports begin with the authenticated student's approved membership ID.
- Teacher reports begin with sessions they conducted. The exception is the class semester report (`lib/data/teacher-register.ts`), which begins with the teacher's `institutionId` and one class and semester and includes every teacher's closed sessions for it; each download is audited.
- The student semester report (`lib/data/student-report.ts`) lists semesters from the student's `studentEnrollments`, newest first, and groups records by subject and type; sessions without a subject group under "Subject not recorded".
- Institution administrator reports always begin with their authorized `institutionId`.
- `$lookup` pipelines include matching institution predicates.
- Implemented filters are program, batch, term, class, subject, session, student name or roll number, date range, and attendance status.
- Detail and summary exports read through a MongoDB cursor rather than loading all rows into memory.
- Explain plans for high-volume report queries must use the documented compound indexes.

### 9.3 Export privacy

Exports never contain:

- Encrypted or decrypted coordinates.
- Firebase UID or authentication tokens.
- Date of birth or gender.
- Classroom codes or secrets.
- Internal audit payloads.

A teacher may export only sessions they personally conducted. Active teacher membership allows starting any active offering in the same institution, but does not grant access to another teacher's session history or roster. The one exception is the class semester report: an approved teacher (or administrator) may download per-student totals for every subject of one class and semester in their college, including other teachers' sessions. It contains no more than the privacy rules above allow, and every download writes a `CLASS_REPORT_EXPORTED` audit event (actor, class, program, batch, term, format (always `xlsx`), and subject count); the on-screen preview is not audited.

## 10. Privacy and security

### 10.1 Location encryption and automatic deletion

- Precise coordinates are encrypted server-side using AES-256-GCM before MongoDB insertion.
- The encryption envelope contains a version, IV, authentication tag, ciphertext, and `keyVersion`.
- Encryption keys exist only in the hosting platform's secret store.
- The attendance record stores derived distance and accuracy, never plaintext coordinates.
- `locationEvidence.expiresAt` is set exactly 30 days after server receipt.
- A MongoDB TTL index automatically deletes the location-evidence document after expiry.
- TTL deletion may occur after the exact expiry instant, but application reads must treat expired evidence as unavailable.
- Ordinary dashboards, reviews, and exports cannot decrypt coordinates.
- Exceptional coordinate access requires a recent platform-admin session, a case reference, and an audit event (Planned; no such access path exists).

### 10.2 Audit integrity

- Application code never updates or deletes `auditEvents`.
- Attendance state updates and their audit events share a transaction.
- Audit data excludes coordinates, Google/Firebase tokens, rotating secrets, and complete export contents.
- Audit events include institution, actor, action, resource, before/after status, reason, server time, and request ID.
- Institution administrators may read their own audit events but cannot modify them (an admin audit-log view is Planned).

### 10.3 Application security

- HTTPS and HSTS are required in production.
- Firebase ID tokens and session cookies are verified with the Admin SDK.
- MongoDB Atlas network access allows only production compute egress addresses or a secure supported connection path.
- The Atlas database user uses least-privilege application credentials.
- All request bodies are schema-validated, and MongoDB operators cannot be supplied through user-controlled filter objects.
- Mutations enforce the same-origin, content-type, and body-size checks in §8.1; there is no separate CSRF token.
- `next.config.ts` sets `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, a limited Content Security Policy (`base-uri`, `object-src`, `frame-ancestors`, `form-action`), and HSTS in production. A fuller script/style CSP is Planned.
- Secrets, session cookies, codes, dates of birth, and exact locations are excluded from browser errors and server logs.
- The `cb_device` check-in cookie is `HttpOnly` and random; only its salted SHA-256 hash is stored, and it is never exposed in API responses, exports, or logs.
- CI runs `npm audit` at high severity; secret and static security scans are Planned.
- India privacy and legal review remains a launch dependency.

### 10.4 Known anti-fraud limitations

The MVP reduces casual remote check-ins through approved identities, a short session window, a per-session code, rate limits, proximity comparison, and the one-phone-per-check-in device check (§7.5). Rotating codes and saved room locations are Planned; the options are compared in [Geofencing options](GEOFENCING.md). It does not guarantee detection of:

- Operating-system GPS spoofing.
- One phone checking in several students after clearing cookies, using a private window, or switching browser (the device check sees each as a new phone).
- A student handing an authenticated phone to another person.
- Live sharing of the classroom code.
- A compromised Google account.

These limitations must be explained to participating colleges.

## 11. MVP performance and reliability

### 11.1 Targets

| Objective | MVP target |
| --- | --- |
| Check-in API p95, excluding browser GPS | Under 2 seconds |
| Session start for a 300-student roster | Under 3 seconds |
| Teacher roster freshness | Within 5 seconds |
| Typical export generation | Under 30 seconds |
| Single-session capacity | At least 300 students |
| Attendance burst | 50 submissions within 5 seconds |

### 11.2 Failure behavior

- Location permission denial creates a clear unverified path after valid code entry.
- An invalid or expired code creates no attendance update.
- A closed or expired session always rejects check-in based on server time.
- Session-start retries with the same `Idempotency-Key` return the prior session; duplicate check-ins are rejected by the conditional `NOT_MARKED` update.
- MongoDB transactions prevent partial roster creation, partial close, or unaudited corrections.
- Five-second polling continues after transient network failures with bounded exponential backoff.
- Export failure returns a safe API error and creates no partial stored file.
- If MongoDB is unavailable, the API fails closed; it never accepts attendance only in browser state.

### 11.3 Backups

- Production uses an Atlas tier with automated backups enabled.
- Backup retention must support recovery from accidental deletion detected within seven days.
- A restore is tested in staging before launch and at least once per release quarter.
- Recovery validation includes memberships, tenant scoping, sessions, attendance records, audit events, indexes, and TTL rules.

### 11.4 Minimal MVP diagnostics

No dedicated monitoring or alerting product is included. The MVP uses only hosting, Firebase, and Atlas provider consoles, the `GET /api/health` endpoint, plus minimal structured server logs for debugging.

Logs may contain request ID, route, response status, duration, internal user ID, institution ID, and safe domain outcome. Logs must never contain authentication tokens, session cookies, codes, coordinates, date of birth, or student report data.

## 12. Testing strategy

### 12.1 Unit tests

- Haversine distance at zero, 29.9, 30.0, and greater than 30 metres.
- Accuracy at 50.0 (passes) and greater than 50 metres (fails).
- A 35-metre teacher reading with a 4.5-metre distance is verified.
- Every verified and unverified location combination.
- Six-digit code generation and uniqueness (rotating-code slot tests are Planned with rotating codes).
- Server-time window enforcement.
- Percentage calculation with awaiting-review records counted absent, open unmarked sessions ignored, and no classes held.
- Teacher review permission: own sessions only, and only while the session's semester is the batch's active semester; administrators may change any record.
- Session-type and lab-group helpers: sessions without a type read as lectures, group and whole-class lab labels, and even auto-split in natural roll-number order (60 → 20/20/20, 61 → 21/20/20).
- Regularization eligibility, attempt limit, and regularized-reason formatting.
- Attendance-state transition rejection.
- Institution scope derivation.

### 12.2 MongoDB integration tests

- Index setup is idempotent and creates all required unique, partial, compound, and TTL indexes.
- Repository methods always include institution scope.
- Cross-institution IDs cannot read or change documents.
- Session start creates the session and complete roster atomically.
- Concurrent duplicate check-ins accept exactly one result.
- Lazy finalization closes the session and marks remaining students absent once.
- Review always creates an audit event.
- Regularization: a request and approval mark the record present with audit events; one resubmission after a rejection, then refusal; concurrent submissions create one request; other students, teachers, and colleges are refused; a direct record review closes the pending request; approval is refused when the record changed after the request; only current-semester sessions are eligible; a subject-wise request creates one request per record with a shared `groupId` and the teacher decides each; mixed-subject requests are refused and a request with any ineligible record creates nothing.
- Teacher regularization: a teacher marks students present for their own sessions all semester, and is refused after the batch advances.
- Invite only: an uninvited Google sign-in is refused without creating a user.
- Roster import: an Excel roster with enrollment numbers issues invitations, and a repeated enrollment number is `ENROLLMENT_CONFLICT`.
- Teacher import: an Excel teacher sheet issues invitations, onboarding is prefilled and keeps the invitation's employee ID, and a duplicate employee ID is refused at staff onboarding.
- Lab groups: auto-split and group-lab rosters contain only the chosen group; each student's lab total counts only their own group's labs with no division; a lab group in use cannot be removed, and groups carry into the next semester.
- Device check: a second student checking in from the same phone in a session becomes `PRESENT_UNVERIFIED` with `SHARED_DEVICE`.
- Invalid codes create no database mutation.
- TTL configuration targets only raw location evidence.
- MongoDB collection validators reject invalid enum and identity shapes.

### 12.3 Authentication tests

- Valid Google-authenticated Firebase ID token creates a server session.
- Tokens from non-Google providers are rejected.
- Unverified email identities are rejected.
- Expired, revoked, malformed, or wrong-project tokens are rejected.
- Email-bound staff invite acceptance requires exact normalized email match; the first-admin operator link may be intentionally email-unbound.
- Deactivated membership blocks access despite a valid Firebase session.
- A Google account without an invitation, membership, or operator access receives `403 NOT_INVITED` and no user record.
- Disallowed-origin, non-JSON, and stale (`auth_time` older than five minutes) session requests are rejected.

### 12.4 End-to-end tests

1. CollegeBox operator creates an institution at `/internal/add-new-college` with a one-time first-administrator link.
2. Administrator accepts with Google, completes staff details, and creates an exact-email teacher invite.
3. Teacher accepts with the invited Google account, completes staff details, and receives the correct role.
4. Administrator imports an Excel roster; a roster-invited student accepts, confirms the prefilled details, and is approved after adding date of birth and gender. An uninvited account is refused at sign-in.
5. Teacher starts a session and a nearby student becomes verified.
6. Out-of-range and denied-location students become unverified.
7. Invalid and expired codes create no records.
8. Lazy finalization marks non-submitters absent.
9. Teacher resolves an unverified record and, with **Mark present**, regularizes several absences of their own sessions in the current semester.
10. Administrator changes a record from a past semester.
11. Student requests subject-wise regularization of several absent sessions and the session's teacher approves some and rejects others; after a rejection the student requests again once.
12. Each authorized staff persona applies report filters and downloads matching XLSX reports.
13. Other roles and institutions cannot access those reports.

### 12.5 Accessibility and browser tests

- Current mobile Chrome and Safari.
- Google redirect and popup sign-in paths.
- Location allowed, denied, dismissed, timed out, and low accuracy.
- Keyboard-only teacher and administrator workflows.
- Screen-reader announcements for code expiry, check-in result, roster refresh, and errors.
- WCAG 2.1 AA contrast, labels, focus, and reduced-motion behavior.
- Automated accessibility checks for shared components and critical screens.
- Visual regression captures at 390, 768, and 1280 px widths.
- Status checks confirm that label, icon, and color remain consistent across dashboards, rosters, dialogs, and reports.
- Zoom testing at 200% for sign-in, onboarding, student check-in, teacher session, and report flows.

### 12.6 Load tests

- Submit 300 check-ins over two minutes, including a 50-request burst.
- Poll one live roster every five seconds while submissions occur.
- Race duplicate check-ins and close requests.
- Retry requests after artificial network timeouts.
- Generate 10,000-row XLSX exports.

## 13. Delivery plan

### 13.1 Continuous integration

`.github/workflows/ci.yml` runs on Node 24:

- `npm ci`.
- `npm audit --omit=dev --audit-level=high`.
- `npm run lint`.
- `npm test` — 152 tests in 25 files, including 50 MongoDB integration tests (`lib/db/workflows.integration.test.ts`) against a disposable MongoDB replica set with strict validators and real transactions.
- `npm run build`.
- `npm run typecheck`.

Planned for CI: authentication tests with the Firebase Admin emulator or verified test tokens, shared-component accessibility and visual-regression checks, secret and static security scans, and critical end-to-end workflows.

### 13.2 Database changes

- Collection validators and indexes are versioned in code.
- `ensure-indexes.ts` and validator setup are idempotent.
- Schema changes are backward-compatible during deployment.
- Destructive migrations require a backup, a tested migration script, and staging rehearsal.
- Application releases run required migration scripts before enabling dependent functionality.
- Migration scripts record their version in a `schemaMigrations` collection (Planned; scripts are currently run manually in the documented order).

### 13.3 Release sequence

1. **Internal alpha:** Synthetic institutions and users; validate Firebase sessions, authorization, attendance states, and exports.
2. **Single-college pilot:** A small number of real classes; calibrate GPS accuracy and teacher review workload.
3. **Multi-college beta:** Validate tenant isolation, admin setup, load targets, and support procedures.
4. **MVP launch:** Onboard operator-created institutions by invitation after security, privacy, accessibility, backup, and legal gates pass.

Feature flags controlling session creation, and exports independently are Planned.

## 14. Technical acceptance criteria

Implementation is complete when:

- Firebase accepts Google as the only authentication provider.
- Server session cookies and every protected endpoint are verified through Firebase Admin.
- MongoDB is never accessed directly from a browser.
- Every tenant query and mutation is institution-scoped and covered by isolation tests.
- Session start, check-in, close, review, teacher regularization, and regularization decisions are atomic and idempotent where required.
- The 30-metre distance and 50-metre accuracy rules are implemented and tested.
- Server time controls code and attendance-window validity.
- Five-second polling keeps the teacher roster current without realtime infrastructure.
- Raw coordinates are encrypted and automatically removed through a 30-day TTL index.
- XLSX exports (the only download format) stream directly without stored public files.
- Email is limited to the optional Resend outbox for invitations and updates on pending college applications, with a copyable-link fallback; no dedicated monitoring integration exists in the MVP.
- Core screens use the approved design tokens, shared components, role navigation, and attendance-status mapping.
- Visual-regression checks pass at 390, 768, and 1280 px widths without copied reference-site assets.
- The 300-student load test meets the stated latency and duplicate-prevention requirements.
- Production backup restoration and MongoDB index setup have been verified.
- Privacy, security, accessibility, and India legal reviews are approved for launch.

## 15. External technical references

- [Firebase Google sign-in for web](https://firebase.google.com/docs/auth/web/google-signin)
- [Firebase session cookies](https://firebase.google.com/docs/auth/admin/manage-cookies)
- [Firebase Admin token verification](https://firebase.google.com/docs/auth/admin/verify-id-tokens)
- [MongoDB Atlas AWS regions](https://www.mongodb.com/docs/atlas/reference/amazon-aws/)
- [MongoDB transactions](https://www.mongodb.com/docs/manual/core/transactions/)
- [MongoDB TTL indexes](https://www.mongodb.com/docs/manual/core/index-ttl/)
- [MDN Geolocation API](https://developer.mozilla.org/en-US/docs/Web/API/Geolocation_API)
- [OWASP Application Security Verification Standard](https://owasp.org/www-project-application-security-verification-standard/)
