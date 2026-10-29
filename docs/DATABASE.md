# CollegeBox Database Architecture

| Field | Decision |
| --- | --- |
| Database | MongoDB Atlas |
| Tenancy model | Shared database, shared collections |
| Tenant key | `institutionId` |
| Active collections | 18 (54 managed indexes) |
| Runtime validation | Zod at the API boundary and MongoDB `$jsonSchema` at persistence |
| Referential model | `ObjectId` references with application-level parent validation |
| Sensitive location retention | Encrypted and automatically deleted after 30 days |

## 1. Multi-tenant decision

CollegeBox is a multi-tenant system because one deployed application and one MongoDB cluster serve many independent colleges. For the MVP, every college does **not** receive a separate database. Instead, all colleges share the same collections and every tenant-owned document contains an `institutionId`.

```mermaid
flowchart LR
    U[Authenticated user] --> M[Approved membership]
    M --> T[Tenant context: institutionId]
    T --> API[Server-only data access]
    API --> Q[Every tenant query includes institutionId]
    Q --> DB[(Shared MongoDB collections)]
```

This model is the right MVP balance because it keeps deployment, migrations, indexes, reporting, backups, and connection pooling simple. A database-per-college model is reserved for a future contractual or regulatory requirement because it multiplies operational work and makes cross-college administration harder.

Tenant isolation is enforced in three layers:

1. The Firebase session resolves a MongoDB user and approved membership.
2. The active `institutionId` comes from that membership, never from a client-provided authorization claim.
3. Every college-owned read and write includes the resolved `institutionId` and uses compound tenant-first indexes.

`users`, `institutions` and `platformOperators` are global collections. `institutionApplications` references the institution it created and is read only by platform operators; new applications are no longer accepted, and the collection keeps earlier ones (pending ones can still be reviewed). The operational `rateLimitBuckets` collection is shared and stores hashed caller/window keys, hit counts and TTL expiry rather than academic tenant data. `emailOutbox` rows carry the `institutionId` of the invitation or application they belong to. All remaining collections are tenant-owned.

## 2. Lean model

```mermaid
erDiagram
    USERS ||--o{ MEMBERSHIPS : joins
    INSTITUTIONS ||--o{ MEMBERSHIPS : owns
    INSTITUTIONS ||--o{ PROGRAMS : offers
    PROGRAMS ||--|{ DOMAINS : embeds
    DOMAINS ||--|{ CLASSES : embeds
    CLASSES ||--o{ LAB_GROUPS : embeds
    PROGRAMS ||--o{ SUBJECTS : defines
    PROGRAMS ||--o{ ACADEMIC_TERMS : contains
    PROGRAMS ||--o{ BATCHES : admits
    ACADEMIC_TERMS ||--o{ BATCHES : active_for
    USERS ||--o{ STUDENT_ENROLLMENTS : enrolls
    CLASSES ||--o{ STUDENT_ENROLLMENTS : contains
    LAB_GROUPS ||--o{ STUDENT_ENROLLMENTS : groups
    ACADEMIC_TERMS ||--o{ STUDENT_ENROLLMENTS : covers
    PROGRAMS ||--o{ ATTENDANCE_SESSIONS : scopes
    BATCHES ||--o{ ATTENDANCE_SESSIONS : scopes
    ACADEMIC_TERMS ||--o{ ATTENDANCE_SESSIONS : scopes
    CLASSES ||--o{ ATTENDANCE_SESSIONS : scopes
    SUBJECTS ||--o{ ATTENDANCE_SESSIONS : scopes
    LAB_GROUPS ||--o{ ATTENDANCE_SESSIONS : scopes
    ATTENDANCE_SESSIONS ||--o{ ATTENDANCE_RECORDS : snapshots
    USERS ||--o{ ATTENDANCE_RECORDS : receives
    ATTENDANCE_SESSIONS ||--o{ LOCATION_EVIDENCE : supports
    ATTENDANCE_SESSIONS ||--o{ AUDIT_EVENTS : audits
    ATTENDANCE_RECORDS ||--o{ REGULARIZATION_REQUESTS : requests
```

The previous standalone `studentProfiles` collection has been removed. Student-only fields now live in the student's college membership as the bounded `studentProfile` subdocument. This removes a one-to-one collection and a repeated lookup while keeping profile data correctly scoped to the college.

The previous standalone `sections` collection has also been removed. A program embeds its bounded list of domains, and each domain embeds its bounded list of classes. Classes such as `CSE-1` are program-level catalog options shared by all batches of that program; a student's batch remains a separate reference. Embedded domains and classes retain stable `ObjectId` values so enrollments and sessions can reference them without storing duplicate class documents. A class may also embed up to 12 lab groups (`labGroups: [{ _id, name, code }]`); a catalog import keeps each group's `_id` stable by its code.

`teacherAssignments` and `courseOfferings` are intentionally absent. Any approved teacher membership may select an active program, batch, the batch's active semester, and an exact embedded class in its own institution. The teacher also chooses one `ACTIVE` subject of the selected program. The attendance session stores those catalog IDs, immutable display-name snapshots, the subject snapshot (`subjectId`, `subjectName`, `subjectCode`), and the teacher ID. Subjects remain a program-owned academic catalog with no semester or class link; the subject fields are optional in the validator so sessions created before subjects were required stay valid, while the API requires a subject for every new session. Each session also stores `sessionType` (`LECTURE` or `LAB`) and, for a lab held for one group, `labGroupId` with a `labGroupName` snapshot; these fields are optional in the validator, sessions without `sessionType` read as lectures, and the API requires the type for every new session.

Global identity fields no longer duplicate `role` or `onboardingComplete`. Those values are derived from the active approved membership:

- No membership: refused at sign-in unless invited (CollegeBox is invite only); an older account with nothing sees a "Not invited yet" page.
- Approved student membership with `studentProfile`: onboarded student.
- Approved teacher or admin membership with `staffProfile`: onboarded staff member.

Historical semester participation remains separate in `studentEnrollments`; it must not be embedded in the current profile because it grows over time. A student's lab group is stored per semester as `studentEnrollments.labGroupId`, mirrored for the current semester in `memberships.studentProfile.labGroupId`, and carried into the new enrollment when the batch advances. Roster invitations may carry it in `staffInvites.studentPlacement.labGroupId`. Roster students also have a university enrollment number (`enrollmentNumber` plus lower-cased `normalizedEnrollmentNumber`) in `staffInvites.studentPlacement`, copied to `memberships.studentProfile` when the student completes the profile; the fields are optional in the validators so profiles and invites created before rosters asked for them stay valid, while the roster import requires them.

Teachers invited from an administrator's Excel sheet carry `staffInvites.staffPlacement` (`fullName`, `designation`, `employeeId`, lower-cased `normalizedEmployeeId`, `phoneNumber`), which prefills staff onboarding; the employee ID is copied unchanged. Every staff profile saved with an employee ID also stores `memberships.staffProfile.normalizedEmployeeId`; the field is optional so older profiles stay valid.

## 3. Active collections

### Identity and tenancy

| Collection | Purpose | Primary uniqueness |
| --- | --- | --- |
| `users` | Global Firebase-linked identity | Firebase UID; normalized email |
| `institutions` | Registered college tenant; optional `minimumAttendancePercent` (1–100, default 75 when missing) used for student attendance warnings | Slug |
| `memberships` | User role and status inside one college; embeds bounded student or staff profile | Institution + user; institution + student roll number; institution + student enrollment number (partial, when present); institution + staff employee ID (partial, when normalized) |
| `staffInvites` | Hashed one-time provisioning links for first admins, teachers, additional admins, and roster-imported students (role `student` with a `studentPlacement` including roll and enrollment numbers, optionally `labGroupId`), and Excel-imported teachers (role `teacher` with a `staffPlacement` including the employee ID) | Unique token hash; one active invite per institution and email; one active student invite per institution and roll number, and per institution and enrollment number; one active teacher invite per institution and employee ID |
| `institutionApplications` | College registration requests submitted before self-application was removed; pending ones are still reviewed by a platform operator. New colleges are created at `/internal/add-new-college` | One `PENDING` application per applicant; one application per institution |
| `platformOperators` | CollegeBox staff allowed to review applications and create colleges; provisioned with `npm run db:create-platform-operator`, which pre-creates the user (placeholder `firebaseUid` `pending:<email>`, replaced on first sign-in) if needed | User |

### Academic catalog

| Collection | Purpose | Primary uniqueness |
| --- | --- | --- |
| `programs` | Courses offered by a college, including duration and embedded domains/classes, each class optionally embedding `labGroups` | Institution + normalized name |
| `academicTerms` | Ordered semesters belonging to a course | Institution + program + sequence |
| `batches` | Start/end-year cohort with one active semester | Institution + program + year range |
| `subjects` | Program subject catalog, reusable across that program's domains/classes; each new attendance session snapshots one active subject | Institution + program + code |
| `studentEnrollments` | Semester-specific student enrollment, with an optional `labGroupId` for that semester | Institution + term + student; institution + term + batch + class + lab group index |

### Attendance and accountability

| Collection | Purpose | Primary uniqueness or retention |
| --- | --- | --- |
| `attendanceSessions` | One teacher-led class attendance window for one subject, with catalog, subject, and display snapshots, a `sessionType` (`LECTURE`/`LAB`), and an optional `labGroupId`/`labGroupName` for group labs; optional `requireCode` (true when students must type the code instead of checking in from the "Class is live" card) | Open six-digit code; exact-class history index; institution + subject + `openedAt` index |
| `attendanceRecords` | One student's result in one session; optional `regularizedAt` and `regularizedBy` (`STUDENT_REQUEST` when a request was approved, `TEACHER` when the teacher marked the student present after close); optional `deviceHash`, a SHA-256 hash of the check-in browser's random token (never the raw token) | Institution + session + student; partial institution + session + `deviceHash` index |
| `regularizationRequests` | A student's request to have an absent record marked present, decided by the session's teacher (`attempt` 1–2; status `PENDING`, `APPROVED`, `REJECTED`, or `CLOSED`). One document per record; records requested together share a `groupId` and carry `subjectId` and `sessionType` | One `PENDING` request per institution + record; institution + record + attempt; institution + `groupId` index |
| `userDevices` | One person on one browser (keyed by the SHA-256 of the anonymous device cookie): `platform` (android, ios, desktop, other), `browser`, `osVersion`, `installed`, `notificationPermission`, the optional web-push subscription `push` ({ endpoint, p256dh, auth }), and `lastSeenAt` (TTL: deleted after 180 days unused) | User + device hash; a push endpoint belongs to one record (partial unique) |
| `locationEvidence` | Encrypted teacher/student coordinates | TTL deletion at `expiresAt` |
| `auditEvents` | Append-only record of material mutations, plus a `CLASS_REPORT_EXPORTED` event for every class semester report download | Resource timeline index |

### Operations

| Collection | Purpose | Primary uniqueness or retention |
| --- | --- | --- |
| `rateLimitBuckets` | Per-route, per-minute request counters keyed by a SHA-256 hash of route, caller, and window | Unique key; TTL deletion at `expiresAt` |
| `emailOutbox` | Optional Resend email queue; recipient and content are AES-256-GCM encrypted, retried with backoff up to 5 attempts | Unique provider message ID when present; TTL deletion at `expiresAt` (30 days) |

Collections for idempotency receipts and schema-migration history are intentionally not provisioned until those flows exist. Session-start retries are deduplicated by a unique `requestKey` on `attendanceSessions` instead of a receipts collection.

## 4. Active-semester model

All semesters belong to a program, while each batch selects exactly one current semester through `batches.activeTermId`.

```mermaid
flowchart LR
    P[Program] --> T1[Semester 1]
    P --> T2[Semester 2]
    P --> T3[Semester 3]
    P --> B1[Batch 2024-2028]
    P --> B2[Batch 2025-2029]
    B1 -->|activeTermId| T3
    B2 -->|activeTermId| T1
```

Students join only through an admin roster import and do not choose catalog fields: the program, batch, domain, class, optional lab group, roll number, and enrollment number come from the invitation's `studentPlacement`. The class must be embedded under the program domain, the batch end year is derived from the program duration, and the server obtains the semester from the batch. These IDs are stored in the membership's current student profile and in the historical `studentEnrollments` row. The student semester report lists semesters from these `studentEnrollments` rows (current and previous, newest first). Student self-onboarding, with its registered-college picker, was removed.

## 5. Write consistency

Student memberships/enrollments self-onboarded before self-registration was removed may still be `PENDING`; a college administrator verifies and approves or rejects them together. Students invited through an admin roster import are created `APPROVED` when they accept the invitation and complete date of birth and gender. Semester advancement updates the batch and current profiles and inserts new-term enrollments without changing old participation. New attendance records snapshot names/roll numbers; legacy records fall back to current membership labels. Sessions support nullable teacher evidence for justified manual mode, unique retry keys, and unique open-slot keys. Expiry and explicit closure share an idempotent transaction; check-ins lock the open session before accepting the result. Operations sharing one MongoDB transaction session execute sequentially.

The workflows that create or change several documents use MongoDB transactions:

- Staff invitation acceptance: user context, invite, and membership.
- Staff profile completion: membership profile (with the employee ID from the invite's `staffPlacement` for an Excel-imported teacher), global display name, and audit event.
- Invited student profile completion: membership profile (copied from the invite's placement, with roll and enrollment numbers), semester enrollment, active institution, and audit event.
- Institution application review (applications already pending): approval activates the institution and issues a first-admin invite; rejection records the reason.
- Semester advancement (one transaction per batch, also in bulk): batch active term, current student profiles, new-term enrollments, the batch's open student invitations moved to the new semester, and audit event.
- Attendance start: teacher evidence, session (with subject, type, and lab group snapshot), roster snapshot (only the chosen lab group's enrollments for a group lab), and audit event.
- Student check-in: same-device lookup in the session, conditional attendance update (with `deviceHash`), location evidence, and audit event. Claiming the open session first serializes check-ins, so the same-device check cannot race.
- Session close: session state, absent conversion, and audit event.
- Manual review: attendance result (with `regularizedBy: "TEACHER"` when marking present on a closed session), closing any pending regularization request, and audit event.
- Teacher regularization: conditional `ABSENT`/`PRESENT_UNVERIFIED` → `PRESENT_MANUAL` update of up to 200 records with `regularizedBy: "TEACHER"`, closing their pending requests, and one audit event per record; all or nothing.
- Regularization request: one request per record with a shared `groupId`, and one audit event each, all or nothing; teacher decisions (one or several in one transaction): request decision, conditional `ABSENT` → `PRESENT_MANUAL` record update with `regularizedAt` and `regularizedBy: "STUDENT_REQUEST"`, and audit events; rejection: request decision and audit event.
- Lab groups: class lab-group list or student assignments (enrollment and current profile together) and audit event.

Unique indexes remain the final concurrency guard. In particular, only one attendance record can exist for a student in a session and only a `NOT_MARKED` record can accept the first check-in transition. A partial unique index allows only one `PENDING` regularization request per record, and a unique `(institutionId, recordId, attempt)` index with a validator-limited `attempt` of 1–2 caps each record at two requests.

## 6. Validation strategy

`lib/db/models.ts` is the TypeScript source for document shapes used by the application. `lib/db/schema.ts` mirrors those shapes as MongoDB JSON Schema and owns the managed indexes.

Every collection validator uses:

```json
{
  "validationLevel": "strict",
  "validationAction": "error"
}
```

Validators enforce required fields, BSON types, enum values, encrypted-location envelope shape, and reject undeclared fields. Compound indexes enforce uniqueness and accelerate the actual tenant-scoped access patterns.

Validators cannot enforce that an `ObjectId` points to a document in the same college. The application therefore reloads catalog parents with `institutionId` in the predicate before writing a relationship.

## 7. Schema operations

For this release, apply `npm run db:schema` before deploying the application to staging/production. The schema command manages 18 collections and 54 indexes, including the `emailOutbox`, `institutionApplications`, `platformOperators`, and `regularizationRequests` collections, the five regularization-request indexes (including `(institutionId, groupId)`), the `(institutionId, termId, batchId, classId, labGroupId)` enrollment index, the partial `(institutionId, sessionId, deviceHash)` attendance-record index, the `(institutionId, subjectId, openedAt desc)` session index, the partial unique `(institutionId, studentProfile.normalizedEnrollmentNumber)` membership and `(institutionId, studentPlacement.normalizedEnrollmentNumber)` active-invite indexes, the partial unique `(institutionId, staffProfile.normalizedEmployeeId)` membership and `(institutionId, staffPlacement.normalizedEmployeeId)` active-invite indexes, and the rate-limit unique-key and TTL indexes; the optional `attendanceSessions` subject snapshot fields, the optional `attendanceRecords.regularizedAt`, `regularizedBy`, and `deviceHash` fields, the optional `attendanceSessions.sessionType`, `labGroupId`, and `labGroupName` fields, the optional `regularizationRequests.groupId`, `subjectId`, and `sessionType` fields, the optional lab-group fields (`programs` `classes[].labGroups`, `studentEnrollments.labGroupId`, `memberships.studentProfile.labGroupId`, `staffInvites.studentPlacement.labGroupId`), the optional enrollment-number fields (`memberships.studentProfile` and `staffInvites.studentPlacement` `enrollmentNumber`/`normalizedEnrollmentNumber`), the optional `staffInvites.staffPlacement` and `memberships.staffProfile.normalizedEmployeeId` fields, new session fields and uniqueness indexes and roster identity fields require updated validators. See [Deployment](DEPLOYMENT.md) for legacy active-session reconciliation and scheduling. Do not run schema changes against an unidentified environment. The semester-wise student, class register, and class semester reports read existing collections and indexes; they add no collections, indexes, or validator changes.

Run in this order when upgrading an existing environment:

```bash
npm run db:migrate-embedded-classes
npm run db:remove-teacher-assignments
npm run db:remove-course-offerings
npm run db:schema
npm run db:seed-test-catalog
```

For a database created by an earlier build, the first migration embeds stable domain/class IDs in programs, rewrites existing memberships and enrollments, and removes the legacy `sections` collection without deleting users. The next migrations remove obsolete teacher assignments, convert historical sessions to direct program/batch/semester/class snapshots, drop the obsolete `courseOfferings` collection, and safely revoke legacy email-only staff invitations while adding non-recoverable token hashes. The schema command creates missing collections, applies strict validators, removes explicitly obsolete indexes, and creates the managed indexes idempotently. The optional seed command idempotently adds the three development colleges and their program catalogs.

Development, staging, and production must use separate databases. Schema commands must be run independently against each environment before its application deployment.
