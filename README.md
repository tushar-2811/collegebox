# CollegeBox MVP

CollegeBox digitizes classroom attendance using existing phones and browsers, without a dedicated biometric device. Teachers open a short session, students check in or request review (including regularization of an absence), and students and teachers download scoped records or semester and class reports as Excel (xlsx) files.

## Launch Setup

See [Deployment guide](docs/DEPLOYMENT.md) and the [updated launch report](docs/LAUNCH_READINESS_REPORT.md). The app is hosted on Vercel (`vercel.json`, region `bom1`), and a Cloudflare Worker Cron Trigger calls `/api/v1/cron/finalize-sessions` and `/api/v1/cron/send-emails` every minute with `CRON_SECRET`. Apply `npm run db:schema` to the intended staging database before using this release: it manages 18 collections and 54 indexes, including session subjects and lecture/lab types, lab groups, the same-phone check-in index, subject-wise regularization groups, manual sessions, retry identifiers, roster snapshots, unique student enrollment numbers on memberships and active roster invites, unique staff employee IDs on memberships and active teacher invites, rate-limit buckets, the email outbox, institution applications, platform operators, and regularization requests. No configured college database was migrated during implementation.

Set `CRON_SECRET` and configure the Cloudflare scheduler. Email is optional: set `RESEND_API_KEY`, `EMAIL_FROM`, `EMAIL_ENCRYPTION_KEY` (at least 32 characters), and `APP_BASE_URL` to email invitations and updates on pending college applications, plus `RESEND_WEBHOOK_SECRET` for delivery status; without them every flow falls back to a copyable link. Production also requires a canonical HTTPS `APP_BASE_URL`, hosted Admin credentials, monitored `SUPPORT_EMAIL`, reviewed privacy/college agreements, isolated environments, and tested backups. Run `npm run check:deployment` to check configuration. Do not use test seeds in production.

## Run locally

```bash
npm install
npm run dev
```

Open the local URL printed by Next.js. All signed-in product routes require Firebase and MongoDB; new accounts start with an empty attendance history.

- `/student` — semester-wise attendance report (semester selector, a table with one row per subject and type (Lecture/Lab) saying how many more classes can be missed against the college minimum or must be attended to recover, a banner for subjects below it, a **Class is live** card to check in with one tap, optional notifications when attendance opens (Android in the browser; iPhone once added to the Home Screen), **Regularize (n)** opening the Regularize page for that subject, Excel download) and live browser-location check-in; `/student/history` lists sessions (filterable by subject and by date: today, yesterday, last 7 days, this month or a custom range; the dashboard's recent classes have the same filters) and lets a student request regularization of a single absent session in the current semester
- `/student/regularize` — find classes by date or subject in the current semester, tick absences across days and subjects, and send one reason; CollegeBox sends one request per subject and type
- `/teacher` — teacher dashboard, session setup (including the required program subject and Lecture/Lab type with an optional lab group, and one-tap **Start again** chips for recent classes), live roster review (search, filters, one-tap mark present and **Approve N in review** with Undo, a quick look at any student, full-screen **Project code**, a sticky action bar on phones, an optional **Students must type the code** switch), a **Today** strip of today's sessions, and closure; **Reports** includes a **Low attendance** list with Excel; `/teacher/requests` has **Student requests** (approve or reject several sessions of a student's request at once) and **Mark present** (mark absent students present for the teacher's own sessions this semester); `/teacher/reports` offers the teacher's own class register and an audited class semester report covering every subject of one class
- `/admin` — staff invitations, a searchable member directory (name, roll or enrollment number, email; students link to their attendance), **Not joined yet** with Remind all per class, student approvals and Excel (.xlsx) roster import (Roll number, Enrollment number, Full name, Email and an optional Lab group column; template downloadable on the page; the private invitation links download as Excel after the import), Excel teacher import (Full name, Employee ID, Phone number, Email and Designation, all required; administrators are still invited one at a time), academic structure, lab groups (`/admin/academics/lab-groups`), semester advancement, and college overview
- `/college/register` — notice that CollegeBox is invite only (college self-application was removed)
- `/platform` and `/internal/add-new-college` — platform-operator review of applications already pending and creation of new colleges (the only way to add one; it invites the first administrator)
- `/reports` — administrator database-backed filters (including subject) with matching Excel exports (teachers are redirected to `/teacher/reports`)

## Connect Firebase and MongoDB

1. Copy `.env.example` to `.env.local` and fill the Firebase browser and Admin SDK values.
2. Enable Google as a sign-in provider in Firebase Authentication and add the local/production domains.
3. Create a MongoDB Atlas database and set `MONGODB_URI` and `MONGODB_DB`.
4. Use a random secret of at least 32 characters for `LOCATION_ENCRYPTION_KEY`.
5. When upgrading an earlier section-based database, run `npm run db:migrate-embedded-classes` once.
6. When upgrading a database that has teacher assignments, run `npm run db:remove-teacher-assignments` once.
7. When upgrading a database that has course offerings, run `npm run db:remove-course-offerings` once.
8. When upgrading legacy email-only staff invitations, run `npm run db:migrate-staff-invites` once.
9. Run `npm run db:schema` once for each database.
10. For local testing, run `npm run db:seed-test-catalog` to add three colleges and their catalogs idempotently.

Google sign-in creates or updates the global MongoDB identity and then creates a secure, HTTP-only server session that lasts 14 days; returning users who open the site or `/sign-in` go straight to their dashboard. CollegeBox is invite only: before creating a user, sign-in requires an invitation link, an open unexpired invitation for the email, an existing college membership (any status) or active platform-operator access; anyone else sees "You are not invited by any college" (403 `NOT_INVITED`) and no user record is created. College roles and onboarding state come from the active institution membership. There is no student self-registration: administrators import an Excel roster that issues exact-email student invitations, and invited students see their name, email, roll number, enrollment number, placement and lab group read-only from the sheet and add only date of birth and gender. Previously self-onboarded students still pending can be approved or rejected by an administrator. Staff join through one-time invitation links; teachers can also be invited in bulk from an Excel sheet, and they then find their name, designation and phone prefilled at staff onboarding with the employee ID fixed (unique within the college). Exact locations are AES-256-GCM encrypted. Every new attendance session records one active program subject and a type (Lecture or Lab, optionally for one lab group), and reports and exports can filter by subject. A group lab's roster contains only that group's students, and each student's lab total counts only the labs they were rostered for, with no division by the number of groups. Location capture keeps the most accurate reading from up to eight seconds of browser readings; a check-in is verified when both readings are accurate to 50 m or better and the distance is at most 30 m. A second student checking in to a session from the same phone (identified by a random HttpOnly `cb_device` cookie, stored only as a hash) goes to teacher review. Attendance supports manual GPS fallback, explicit present/absent review (teachers can change their own sessions' records while the semester is still the batch's active semester), subject-wise student regularization requests decided by the session's teacher, bulk teacher regularization, expiry finalization, and audited semester advancement. Attendance % is present ÷ classes held; check-ins awaiting teacher review count as absent until approved and are shown separately. Reports use institution-local dates, preserve new roster identity snapshots, and support exact-session and summary downloads in Excel (xlsx) only, without silently capping rows; PDF and CSV are not offered for any download or upload (student and teacher roster imports and the post-import invitation-link lists are Excel too).

New colleges are created only by a platform operator at `/internal/add-new-college`, which invites the first administrator; `/platform` still reviews applications submitted before self-application was removed. Provision an operator with `npm run db:create-platform-operator -- --email ...`; the person does not need to have signed in first (the account is pre-created and linked by email on first sign-in). Administrators can import a nested JSON catalog at `/admin/setup`; operators can also import a catalog with `npm run db:import-catalog -- /absolute/path/to/catalog.json`. The payload contains `college` and `programs`. Each program contains `durationYears`, `semesters`, embedded `domains` with `classes`, program-scoped `subjects`, and `batches` with `startYear` plus `activeSemesterNumber`. The importer derives each batch end year from program duration and preserves stable embedded IDs across repeated imports.

The database uses a shared-collection multi-tenant model with strict MongoDB JSON Schema validators. See [Database architecture](./docs/DATABASE.md). Upgrade an existing database with the listed migration commands, then apply validators and indexes with `npm run db:schema`.

## First administrator and staff invitations

Creating a college at `/internal/add-new-college` (or approving an application still pending at `/platform`) issues an email-bound first-admin link. For a college imported with the CLI, create its first one-time administrator link by slug:

```bash
npm run db:create-admin-invite -- --institution maharaja-agrasen-institute-of-technology
```

Set `APP_BASE_URL` in the environment, or pass `--base-url https://collegebox.com`, before creating a production link. Add `--email admin@college.edu` when the first-admin link should be bound to an exact Google account. Share the generated link privately; the token is stored only as a hash, expires after seven days, works once, and cannot be recovered later. Revoke an unused operator link with:

```bash
npm run db:revoke-staff-invite -- --token <token-from-link>
```

After the first administrator accepts the link and completes their profile, they can create exact-email teacher or additional-administrator links from `/admin/people` (emailed when email is configured) and resend or revoke unused links there, one at a time or by ticking several (the list shows 10 at a time with **Show more**). Administrators can also approve/reject pending students and deactivate/reactivate student or teacher access.

## Verification

```bash
npm audit --omit=dev --audit-level=high
npm run lint
npm test
npm run build
npm run typecheck
```

CI (`.github/workflows/ci.yml`, Node 24) runs `npm ci` and these commands in this order. `npm test` runs 149 tests in 24 files, including 50 integration tests on a disposable MongoDB 8.0 replica set with strict validators and real transactions. Its first run downloads a test binary to a temporary cache; it never uses `MONGODB_URI` or mutates the configured college database. Integration cases cover 300 concurrent check-ins, exports beyond 10,000 rows, lab-group rosters and totals, subject-wise and teacher regularization, same-phone check-ins, refusal of uninvited sign-ins without creating a user, Excel roster import with enrollment numbers, Excel teacher import with prefilled onboarding, a fixed employee ID and refusal of a duplicate employee ID, bulk resend and revoke of invitations, one open session per teacher and per class (labs of different groups excepted), bulk semester advancement that skips blocked batches and moves open invitations, student regularization requests split per subject from the Regularize page, date-filtered session lists in the college's timezone, student class lists filtered by subject, bulk mark-present from the live roster, the college attendance minimum setting, recent-class choices for teachers, the student calendar, check-in from the Class is live card with the code requirement, the low-attendance list, the student quick look, and attendance notifications (device records, shared phones, roster targeting, expiry and dead subscriptions). Authentication-emulator, accessibility/visual-regression, end-to-end, and load suites are Planned; real-device OAuth/GPS and production-tier performance still need pilot verification.

Product requirements live in [`docs/PRD.md`](docs/PRD.md), architecture in [`docs/TRD.md`](docs/TRD.md), the visual system in [`docs/DESIGN.md`](docs/DESIGN.md), and location-verification options not yet built in [`docs/GEOFENCING.md`](docs/GEOFENCING.md).
