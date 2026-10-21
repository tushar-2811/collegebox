# CollegeBox Launch Readiness Report

**Audit date:** 30 September 2026  
**Current Decision (1 October 2026):** Software fixes implemented and locally verified; proceed to isolated staging setup and pilot sign-off. Public launch remains gated by schema deployment, scheduler/secrets, real-device checks, privacy approval and operational recovery verification.
**Scope:** Repository source, product requirements, authentication and authorization, attendance workflows, reporting, academic administration, database metadata, production build, dependency advisories, and anonymous browser/HTTP checks.

## 1. Executive Summary

### Implementation Update - 1 October 2026

The findings below preserve the original 30 September audit. They are historical evidence, not a statement that all listed code defects remain. The implementation now includes:

| Finding | Implemented | Remaining Gate |
| --- | --- | --- |
| F01 | Patched Next.js/Admin SDK and gRPC dependency; no high/critical production advisories | Three moderate production UUID advisories remain triaged; review updates |
| F02/F05 | Idempotent transactional expiry/close, scheduler endpoint, retry keys, cryptographic codes and open-slot uniqueness | Apply schema/indexes and enable the supported once-per-minute scheduler; codes are fixed/time-limited, not rotating |
| F03/F04 | Pending student enrollment, admin approvals/rejection/deactivation, active-college authorization and self-reactivation prevention | Verify the college roster; legacy approved students are not retroactively re-approved |
| F06/F15 | Manual sessions, student no-GPS review, present/absent decisions with reasons, seven-day teacher limit, redirect fallback and clean Firebase sign-out | Real-device OAuth/GPS tests; student correction-request UI remains deferred |
| F07/F08/F16 | Complete aggregate totals, paginated history, uncapped cursor-based CSV/XLSX, exact-session/summary downloads, safe CSV text, Unicode PDF fonts and institution-local class dates | PDFs explicitly reject over 5,000 output rows/unsupported scripts; production export load and college report template need sign-off |
| F09 | Audited next-semester advancement preserving old enrollments and updating current profiles | Catalog edits and exceptional profile/class corrections remain operator-assisted |
| F10 | Shared MongoDB rate limits, mutation-origin checks, bounded UTF-8 bodies, controlled errors, coordinate/freshness validation and recent-admin checks | Configure trustworthy forwarded IP handling and actual production limits |
| F11 | Privacy/terms/contact surfaces and a deployment privacy-review gate | Legal/minors/data-agreement approval and monitored request channel are external requirements |
| F12/F13 | CI, integration replica-set tests, bounded connection pool, generic health endpoint, security headers and deployment runbook/configuration checker | Production environment isolation, backups/restore, alerts, domain/TLS, version-control release baseline and key rotation are not deployed/verified |
| F14 | Student access management and semester advancement UI | Full self-service catalog/platform-admin/audit-view features remain deliberately operator-assisted or deferred |

Verification now includes real MongoDB transactions, 300 concurrent check-ins without lost/duplicate results, 10,001-row exports, cross-college/other-teacher export isolation, roster approvals, suspension/re-onboarding, concurrent close/check-in, scheduler expiry and rollover. The locally configured college database was not migrated or populated; integration tests use a disposable replica set. See [Deployment guide](DEPLOYMENT.md) for the required schema/environment rollout and remaining gates. Local concurrency timing is not a production latency/SLA claim.

The supported USP is now hardware-free classroom attendance with one-click scoped raw/summary downloads. Automated correction requests, rotating codes, guaranteed fraud prevention and legally approved production processing are not claimed.

**Final verification, 1 October:** 52 tests in 12 files pass, including ten real-MongoDB integration cases; lint, TypeScript and the production build pass with no editor diagnostics. The production dependency gate passes with three moderate UUID findings remaining. Public homepage/sign-in/privacy/terms pages returned 200 with no horizontal overflow or broken images at 390, 768 and 1280 pixels. Production security headers, anonymous redirects, cross-origin login rejection and disabled demo login were confirmed. Authenticated mobile UI, actual Google accounts/GPS and production latency remain staging/pilot checks.

**Configuration gate:** The local deployment checker intentionally fails until hosted Firebase credentials, CRON_SECRET, canonical HTTPS APP_BASE_URL, monitored SUPPORT_EMAIL and privacy/data-agreement approval are configured. The health endpoint returns 503 under that incomplete production configuration. No real college database schema migration or deployment was performed.

CollegeBox has a functioning implementation of the main digital-attendance workflow: Google identity, college memberships, registered-catalog onboarding, staff invitations, teacher sessions, student check-in, location-assisted verification, manual present marks, and downloadable attendance data.

The strongest launch risks are not styling or compilation. They concern security dependencies, trustworthy class rosters, session finalization, complete and accurate reports, location failures, and operating the service safely with real college data.

The application compiles and its existing tests pass. That does not establish production readiness: there are only 17 tests across four files, without authenticated integration, concurrency, load, or full end-to-end coverage.

Recommended release strategy:

1. Resolve the critical dependency advisory and the P1 correctness/access-control findings.
2. Deploy an isolated staging environment and demonstrate the acceptance tests in this report.
3. Run one supervised college/class pilot with an approved student roster and a named support owner.
4. Measure attendance completion, GPS exceptions, reporting accuracy, and teacher time saved.
5. Expand only after the pilot meets its acceptance criteria and production operations are verified.

No application fixes, deployments, migrations, attendance submissions, invitations, or production-data changes were performed during this audit. Database inspection was limited to collection definitions and index metadata. The environment connected by the local configuration was not independently classified as development, staging, or production.

## 2. Product Positioning And USP

### Recommended customer-facing statement

> CollegeBox turns manual classroom attendance into a digital record using the phones and browsers teachers and students already have. No dedicated biometric attendance device is required. Teachers open a time-limited attendance session, students check in, and teachers review exceptions and download attendance data in one click.

### What the USP actually means

| Customer problem | CollegeBox approach | Necessary qualification |
| --- | --- | --- |
| Repeated manual roll calls | Students submit attendance during a short teacher-led session | Students need an eligible account, a usable device, and connectivity; a teacher fallback is necessary |
| Purchase and maintenance of biometric terminals | Browser-based workflow on existing phones/computers | This removes dedicated biometric hardware, not the need for devices, hosting, or internet access |
| Rebuilding attendance spreadsheets | Attendance records are stored centrally and exported as CSV, Excel, or PDF | Current exports are row-level data, not complete monthly/semester summary workbooks |
| Unclear student attendance | Personal dashboards with verified, manual, absent, and unverified results | Current totals are calculated from a capped record set and need correction |
| Untraceable manual changes | Application-generated audit events | An application audit trail is not automatically tamper-proof |

The hardware-free approach is valuable, but it is not inherently unique among attendance applications. The defensible proposition should be the complete teacher workflow: fast setup, reliable exceptions, trustworthy totals, easy college onboarding, and useful reports without spreadsheet rebuilding. Validate differentiation through competitor research and actual teacher interviews; neither was performed in this repository audit.

### Claims supported today versus claims to hold back

- Supported by code: no dedicated biometric hardware; Google sign-in; exact-class eligibility checks; one-time location capture; role-scoped raw CSV/XLSX/PDF download; teacher manual present marks; encrypted location evidence.
- Partially supported: one-click download works after filters are chosen, but one-click session reports and ready-made monthly/semester summaries are not implemented.
- Do not claim yet: rotating codes, automatic session finalization, self-service academic administration, student correction requests/history, fraud-proof presence, or proven attendance completion in under two minutes.
- Treat the two-minute attendance target, 80% time-saving target, and sub-30-second export target as pilot metrics, not measured outcomes.
- Browser GPS is supporting evidence, not biometric identity verification or a guarantee against spoofing or phone sharing. A 30-metre radius also cannot reliably distinguish adjacent classrooms or different floors.

### Intended product flow

```mermaid
flowchart LR
    A[Approved college catalog and student roster] --> B[Teacher opens time-limited session]
    B --> C[Students use QR or session code]
    C --> D[Eligibility and location-assisted checks]
    D --> E[Verified result or teacher exception review]
    E --> F[Server finalizes session and absences]
    F --> G[Accurate class and semester totals]
    G --> H[One-click scoped download]
```

Server finalization, reliable fallback, complete totals, and summary reports need the work identified below. This diagram is the intended launch flow, not a claim that every step is complete.

## 3. What Is Already Implemented

| Area | Current implementation | Evidence/qualification |
| --- | --- | --- |
| Authentication | Firebase Google sign-in and five-day HttpOnly session cookie; Secure in production; SameSite=Lax | Source reviewed; actual Google login on production devices not tested |
| Authorization | MongoDB-approved membership determines role and active college; teacher exports/sessions are scoped to their user ID | Anonymous boundaries verified; authenticated cross-tenant isolation still needs integration tests |
| Staff provisioning | Hashed, expiring, single-use invitations; email-bound teacher/admin invitations; teacher deactivation | Initial college/admin provisioning uses operator scripts |
| Student onboarding | Validated program/domain/batch/class choices; transactionally writes membership and semester enrollment | Immediately approves self-selected students; does not establish roster authenticity |
| Database | 13 collections, strict BSON validators, 29 managed indexes, transactions and uniqueness guards | Read-only metadata matched all declared validators and managed indexes in the configured database |
| Attendance start | Selects an active catalog class and snapshots matching approved students into NOT_MARKED records | No overlap/idempotency guard for session creation |
| Student check-in | Exact academic placement and roster checks; conditional first check-in; 30-metre/accuracy classifier | Browser-supplied coordinates remain untrusted; additional validation is needed |
| Teacher review | Manual present marking and explicit session closure | UI does not expose rejection/absent decisions or custom reasons |
| Location privacy | AES-256-GCM encrypted evidence with 30-day expiry and a TTL index | TTL configuration verified; actual expiry timing, backups, and key rotation not tested |
| Reporting | Program/batch/semester/class/student/date/status filters and CSV/XLSX/PDF downloads | Silent caps, date semantics, spreadsheet safety, and PDF character support need fixes |
| Public experience | Homepage assets render; Google sign-in control appears; production demo control is absent | Homepage checked at 390, 768, and 1280 pixels; protected screens were not browser-tested |

## 4. Launch Findings

Priority definitions:

- **P0:** Immediate security launch blocker. Resolve or formally establish non-applicability before any real-data pilot.
- **P1:** Fix before routine production attendance use. Supervised pilot exceptions require a documented alternative, a named owner, and explicit college agreement.
- **P2:** Complete before broad/self-service rollout, or clearly remove the associated promise from the launch scope.

### F01 - P0: Production dependencies have an unresolved critical advisory

**Evidence:** `npm audit --omit=dev` reported 12 dependency vulnerabilities: one critical, two high, and nine moderate. The installed Next.js 16.3.2 is affected by reported Windows-hosted RCE and AVIF image-optimization RCE advisories. High findings also affect sharp and brace-expansion. These are dependency advisories, not 12 demonstrated exploitable application bugs.

**Required work:** Upgrade Next.js to a patched compatible release and align eslint-config-next. The audit currently proposes Next.js 16.3.7. Update/triage affected transitive dependencies and repeat tests, lint, typecheck, build, and dependency audit. Do not blindly run `npm audit fix --force`: the tool also proposes an ExcelJS downgrade that may break the export implementation. Record whether each advisory is reachable on the selected deployment platform.

**Acceptance:** No unresolved applicable critical/high advisory; remaining findings have documented impact, mitigation, and an owner.

**Sources:** [../package.json](../package.json); [../package-lock.json](../package-lock.json). Advisories: [Windows-hosted Next.js RCE](https://github.com/advisories/GHSA-p293-qw3h-jr36), [AVIF image-optimization RCE](https://github.com/advisories/GHSA-2xp9-vwfh-vxw4).

### F02 - P1: Expired sessions do not automatically finalize attendance

**Evidence:** Check-in rejects sessions after closesAt, but only an explicit PATCH close changes the session to CLOSED and converts NOT_MARKED records to ABSENT. The frontend countdown does not call close, and no scheduled finalizer was found. Dashboards count OPEN states even after their deadlines. Code allocation ignores expired OPEN sessions while the unique index still reserves their codes.

**Impact:** A teacher who closes the browser can leave attendance unfinished indefinitely, with missing absences and misleading open-session counts.

**Required work:** Implement an idempotent server-side expiry finalizer, using an authenticated scheduler and/or transactional lazy finalization on relevant reads. Align expiry, code allocation, dashboards, and report behavior. Re-check session state and the server-time deadline as part of the final check-in acceptance operation rather than only before multiple database reads.

**Acceptance:** A session finalizes without the teacher's browser; missed students become absent exactly once; closed/expired sessions cannot accept self-check-ins; concurrent close/check-in produces a consistent result.

**Sources:** [../app/api/v1/check-ins/route.ts](../app/api/v1/check-ins/route.ts); [../app/api/v1/sessions/[id]/route.ts](../app/api/v1/sessions/[id]/route.ts); [../app/teacher/session/[id]/session-client.tsx](../app/teacher/session/[id]/session-client.tsx); [../lib/db/schema.ts](../lib/db/schema.ts).

### F03 - P1: Student identity and class membership are self-asserted

**Evidence:** Any verified Google account can choose a registered institution/class, supply an unused roll number, and receive an APPROVED membership and enrollment immediately. Catalog validation confirms that a class exists, not that the person belongs to it. There is no student approval/import reconciliation workflow, and the directory offers deactivation only for teachers.

**Impact:** Non-students can join a college roster, or someone can claim another student's roll number. A reliable official attendance record cannot depend only on a self-selected identity.

**Required work:** For a pilot, obtain a college-approved student roster and use a controlled enrollment/approval mechanism. For general rollout, add roster import/reconciliation or admin approval, student deactivation, and a process for roll-number disputes. A college email-domain rule can supplement, but not replace, roster verification.

**Acceptance:** Only college-authorized students enter the roster; a wrong roll number or class can be corrected through an audited process.

**Sources:** [../app/api/v1/onboarding/route.ts](../app/api/v1/onboarding/route.ts); [../app/admin/people/page.tsx](../app/admin/people/page.tsx).

### F04 - P1: Institution suspension and deactivated membership handling are incomplete

**Evidence:** Session resolution checks approved membership but not the institution's current ACTIVE/APPROVED state. A user with no approved membership falls back to an unonboarded student. Student onboarding then upserts an APPROVED membership without rejecting an existing DEACTIVATED membership. This creates a source-level path for re-onboarding to overwrite a college's deactivation decision; it was not exercised against real accounts.

**Required work:** Enforce current institution status on protected operations. Prevent self-onboarding from reactivating or changing the role of an existing rejected/deactivated membership. Add explicit, audited reactivation and operator suspension/recovery procedures. Require completed staff onboarding for privileged mutations and recent authentication for high-impact administrator actions.

**Acceptance:** Deactivated users cannot self-reactivate; a suspended college cannot start attendance, check in, invite staff, or access new reports according to the agreed suspension policy.

**Sources:** [../lib/auth/session.ts](../lib/auth/session.ts); [../app/api/v1/onboarding/route.ts](../app/api/v1/onboarding/route.ts); [../app/api/v1/staff-memberships/[id]/route.ts](../app/api/v1/staff-memberships/[id]/route.ts).

### F05 - P1: Session creation permits accidental duplicates and does not rotate codes

**Evidence:** The session endpoint has no idempotency key or same-teacher/class overlapping-session check. Codes use Math.random and remain fixed for the entire session. Code availability is checked before insertion; duplicate-key conflicts are not explicitly retried. The homepage and requirements describe rotating codes.

**Required work:** Add a concurrency-safe overlap guard and request idempotency for session creation. Use cryptographic random generation, handle uniqueness collisions, and either implement server-validated code rotation or describe the actual time-limited fixed-code model honestly. Add abuse controls even if rotation is deferred.

**Acceptance:** Repeated taps/retries create one intended roster/session; competing requests produce a controlled conflict rather than duplicate attendance or an unhandled error.

**Sources:** [../app/api/v1/sessions/route.ts](../app/api/v1/sessions/route.ts); [../app/page.tsx](../app/page.tsx).

### F06 - P1: Teacher GPS failure and exception review do not have a complete fallback

**Evidence:** Teacher location is mandatory in the start UI and API. Denied/unavailable teacher GPS prevents even a manual attendance session. The check-in API accepts null student location as unverified, but the ordinary permission-denied/timeout UI does not offer that path. Teacher controls only approve/mark present with fixed reasons; the API can mark ABSENT, but the UI cannot reject an unverified claim. Live present counts include PRESENT_UNVERIFIED.

**Required work:** Provide an explicitly degraded/manual session mode, student submit-for-review fallback, approve/reject controls, editable mandatory reasons, and accurate resolved-present versus unverified counters. Preserve separate result states and audit every decision. Test indoor low-accuracy readings with real classes.

**Acceptance:** A legitimate class can finish attendance without reliable GPS; uncertain submissions can be approved or rejected; unverified results are never presented as resolved presence.

**Sources:** [../app/teacher/start/start-session-client.tsx](../app/teacher/start/start-session-client.tsx); [../app/api/v1/sessions/route.ts](../app/api/v1/sessions/route.ts); [../app/student/check-in/check-in-client.tsx](../app/student/check-in/check-in-client.tsx); [../app/teacher/session/[id]/session-client.tsx](../app/teacher/session/[id]/session-client.tsx).

### F07 - P1: Reports and dashboard totals silently omit older/larger datasets

**Evidence:** Exports use limit(10_000), student attendance uses limit(500), teacher history uses limit(100), and student search matches at most 500 memberships. The teacher dashboard labels its capped session count as All sessions. A modest 100-student class with 120 sessions already exceeds the 10,000-row export cap. Authorized session lists are loaded without a corresponding bound, and export files are assembled in memory rather than incrementally streamed.

**Required work:** Separate complete database aggregates from paginated UI history. Provide complete exports using a bounded, cursor-based design or an explicit large-export workflow. Never silently label a truncated export as complete. Add source count/exported count and prevent download on incomplete results until supported. Load-test memory and hosting limits before claiming full-semester exports.

**Acceptance:** Totals and exports remain correct beyond 500 records, 100 sessions, 500 matched students, and 10,000 exported rows; the UI clearly communicates any intentional limit.

**Sources:** [../lib/data/exports.ts](../lib/data/exports.ts); [../lib/data/live.ts](../lib/data/live.ts); [../app/teacher/page.tsx](../app/teacher/page.tsx); [../app/api/v1/exports/attendance/route.ts](../app/api/v1/exports/attendance/route.ts).

### F08 - P1: Export date semantics, character support, and spreadsheet safety need fixes

**Evidence:** Export date filters use session.openedAt, but the Date column uses checkedInAt or updatedAt. A manual change can therefore display a different date from the class being filtered. PDF uses standard Helvetica; a local encoding probe failed for Hindi and Chinese names. PDF rows truncate names and details. CSV quotes cells but leaves a value such as =1+1 unchanged, allowing spreadsheet formula interpretation for user-controlled fields. Export dates are hardcoded to Asia/Kolkata rather than the institution timezone.

**Required work:** Use the class/session date as the attendance date and expose check-in/review times separately. Embed an appropriate Unicode font with script/layout support; wrap rather than lose required identifiers. Neutralize spreadsheet formula-leading values and test CSV/Excel behavior. Use institution-local date boundaries consistently; avoid server-local midnight for admin today totals.

**Acceptance:** Names, roll numbers, dates, and results survive all formats; a later correction does not move the class date; formula-like input opens as literal data; timezone boundaries match filters.

**Sources:** [../lib/data/exports.ts](../lib/data/exports.ts); [../app/api/v1/exports/attendance/route.ts](../app/api/v1/exports/attendance/route.ts); [../lib/data/live.ts](../lib/data/live.ts).

### F09 - P1: Semester advancement can leave existing students ineligible

**Evidence:** Catalog import changes batches.activeTermId. Existing membership profiles and studentEnrollments are not advanced by that change. Session eligibility requires an exact term match in both places, and completed students cannot resubmit onboarding. The academics page is read-only, with no advancement/reassignment workflow. Historical student names and roll numbers are read from current profiles during export rather than snapshotted with the roster.

**Required work:** Add an audited semester-advancement workflow that creates new-term enrollments and updates current membership placement without deleting old participation. Add controlled class/roll corrections. Validate import changes before applying them, preserve referenced class IDs, and decide whether official historical exports must retain roster-time identity values.

**Acceptance:** Advancing a batch makes existing students eligible for the new semester while old attendance remains unchanged and exportable. For an initial single-term pilot, record the interim operator procedure and prohibit untested rollover.

**Sources:** [../scripts/import-college-catalog.ts](../scripts/import-college-catalog.ts); [../app/api/v1/check-ins/route.ts](../app/api/v1/check-ins/route.ts); [../app/admin/academics/page.tsx](../app/admin/academics/page.tsx).

### F10 - P1: Abuse protection and consistent API error handling are missing

**Evidence:** No application rate limiter, CSRF token/Origin validation, or recent-auth check was found. Location schemas do not bound latitude/longitude or enforce freshness of capturedAt. A local classifier probe accepted latitude 360 as nearby verified presence. A malformed JSON request to the production auth endpoint returned HTTP 500 instead of a controlled 400. Several fetch-based flows lack a network-error recovery path and can stay in loading states.

**Required work:** Rate-limit login exchange, code lookup/check-in, invitation operations, and exports using a shared production mechanism. Add explicit request-origin/CSRF protection for cookie-authenticated mutations and session establishment; SameSite=Lax is useful but is not the full documented control. Validate coordinate ranges, finite values, freshness, body size, and content type. Return structured 4xx/5xx errors and recover UI state after network failures. Invalid coordinates must never produce PRESENT_VERIFIED. These checks do not eliminate deliberate valid-looking GPS spoofing.

**Acceptance:** Bounded abuse tests return controlled 429 responses; cross-origin mutation tests are rejected; malformed/stale/out-of-range inputs produce controlled errors; retries do not leave permanently disabled controls.

**Sources:** [../app/api/v1/auth/session/route.ts](../app/api/v1/auth/session/route.ts); [../app/api/v1/check-ins/route.ts](../app/api/v1/check-ins/route.ts); [../lib/domain/attendance.ts](../lib/domain/attendance.ts); [../app/teacher/start/start-session-client.tsx](../app/teacher/start/start-session-client.tsx).

### F11 - P1: Privacy and institutional data policies are not launch-ready

**Evidence:** There is a short product/privacy explainer at /docs, but no full /privacy or /terms page, no policy links on sign-in, and no access/deletion/grievance workflow. Date of birth and precise location are collected. The requirements explicitly defer age/guardian-consent implementation and require an India privacy/legal review. TTL expiry is asynchronous and does not establish how copies in backups are retained.

**Required work:** Obtain a qualified legal/privacy review for the actual users and launch jurisdictions, including applicable DPDP requirements and under-18 handling. Publish notices and terms with purposes, collected data, retention, processors, college/CollegeBox responsibilities, rights/request channels, and support contacts. Agree institutional attendance retention, deletion exceptions, breach handling, and backup retention. Minimize date-of-birth/gender collection unless justified. Define whether the pilot excludes minors until an approved process exists.

**Acceptance:** College agreement and user-facing policies approved; notices shown before collection; a real request channel and owner exist; minors policy and retention schedule are documented.

**Sources:** [../app/docs/page.tsx](../app/docs/page.tsx); [../app/sign-in/sign-in-client.tsx](../app/sign-in/sign-in-client.tsx); [../docs/PRD.md](./PRD.md).

### F12 - P1: Automated release confidence does not cover attendance safety

**Evidence:** Four test files contain 17 passing tests for attendance classification, schema metadata, filters, and Firebase error messages. No endpoint integration, cross-tenant, browser E2E, concurrency, or load suite was found. No CI workflow was found. All application files are currently untracked in Git, so there is no committed release baseline in this worktree.

**Required work:** Establish an approved version-control baseline and CI gate. Add tests for staff roles, invitations, deactivation/re-onboarding, institution suspension, exact roster snapshots, cross-tenant access, repeated check-ins, concurrent close/check-in, duplicate session creation, expiry finalization, review permissions, rollover, and export counts/formats. Use separate staging accounts/data and real Android Chrome/iPhone Safari sessions. Load-test the documented 300 near-simultaneous check-ins before enabling comparable class sizes.

**Acceptance:** Reproducible CI build from committed source; critical endpoint and two-college isolation tests pass; representative mobile and concurrency tests pass; load results meet the agreed class size and hosting limits.

**Sources:** [../package.json](../package.json); [../lib/domain/attendance.test.ts](../lib/domain/attendance.test.ts); [../lib/db/schema.test.ts](../lib/db/schema.test.ts); [../lib/domain/report-filters.test.ts](../lib/domain/report-filters.test.ts); [../lib/firebase/auth-errors.test.ts](../lib/firebase/auth-errors.test.ts).

### F13 - P1: Deployment, recovery, and production operations are not evidenced

**Evidence:** The repository contains setup scripts and an environment sample, but no verified production deployment/runbook, health endpoint, alerting, backup restore test, or environment-isolation evidence. The MongoDB client uses driver defaults: the local probe showed maxPoolSize=100 and serverSelectionTimeoutMS=30000, rather than the documented initial pool size of 10. APP_BASE_URL was absent in the local configuration, and the first-admin script falls back to localhost. Production environment schema fields are optional. Local responses did not carry CSP, anti-framing, nosniff, referrer, permissions, or HSTS headers; a hosting proxy could add them, but that was not verified.

**Required work:** Deploy staging/production with separate Firebase resources and databases; enforce production configuration; pin supported Node and compute region; configure bounded MongoDB pools/timeouts after load testing; validate external invitation origins; add dependency-aware health checks and error/availability alerts. Configure security headers with Firebase/Google-compatible CSP and clickjacking protection. Verify DNS/TLS and hosting headers on the actual domain. Establish backups, restore tests, key-version/rotation procedures, least-privilege database credentials, incident contacts, rollback, and secret rotation.

**Acceptance:** A clean environment can be provisioned from a runbook; preview builds cannot touch production data; a restore and rollback are demonstrated; failures alert a named owner; required config mistakes fail clearly instead of surfacing during attendance.

**Sources:** [../lib/db/mongodb.ts](../lib/db/mongodb.ts); [../lib/env.ts](../lib/env.ts); [../next.config.ts](../next.config.ts); [../.env.example](../.env.example); [../scripts/create-admin-invite.ts](../scripts/create-admin-invite.ts); [../docs/TRD.md](./TRD.md).

### F14 - P2: College administration is operator-assisted, not self-service

**Evidence:** The academics page displays programs and subject/class counts but does not create/edit programs, classes, terms, or batches. Institution approval and first-admin setup use CLI workflows. There is no admin audit-log view, account-data request interface, or student management action. Settings and profiles are read-only. One role is stored per user/institution, despite broader multi-role language in the requirements.

**Required work:** For a pilot, document a supported operator catalog/import/change process and expected response time. Before self-service college rollout, implement the promised catalog, student-management, audit-view, and institution-management controls, with deliberate role policy. Do not turn every deferred feature into a prerequisite for one supervised pilot.

**Sources:** [../app/admin/academics/page.tsx](../app/admin/academics/page.tsx); [../app/admin/people/page.tsx](../app/admin/people/page.tsx); [../scripts/import-college-catalog.ts](../scripts/import-college-catalog.ts); [../lib/db/models.ts](../lib/db/models.ts).

### F15 - P2: Corrections and mobile authentication need an explicit launch policy

**Evidence:** There is no student correction-request workflow. The manual record-update endpoint does not enforce the documented seven-day teacher correction limit. Sign-in uses popup only, without the documented mobile redirect strategy. Firebase client authentication is not explicitly cleared after establishing the server cookie or on the application's server-only logout.

**Required work:** Enforce the agreed correction window and admin escalation. Either implement student requests or provide a college-approved, audited support process and remove correction-history claims. Test Google sign-in and invitations on real mobile Safari/Chrome; add a suitable redirect fallback and clear temporary Firebase client auth state. Review shared-device logout behavior.

**Sources:** [../app/api/v1/attendance-records/[id]/route.ts](../app/api/v1/attendance-records/[id]/route.ts); [../app/sign-in/sign-in-client.tsx](../app/sign-in/sign-in-client.tsx); [../app/invite/[token]/invite-accept-client.tsx](../app/invite/[token]/invite-accept-client.tsx); [../components/product-shell.tsx](../components/product-shell.tsx).

### F16 - P2: The one-click report promise needs a teacher-ready deliverable

**Evidence:** Reports provide raw attendance rows and a record count. There are no monthly/semester student-summary sheets, shortage lists, class-by-date attendance registers, saved presets, or sessionId report filter. The closed-session Open report link opens the general teacher report rather than that session. Student UI exposes only CSV, although XLSX/PDF are supported by the authorized endpoint.

**Required work:** Agree the first pilot college's actual report template. Add a scoped export action from the session/class screen and a useful summary workbook/PDF, rather than requiring teachers to rebuild totals. Prioritize this before broader marketing of reports that are already done. Saved presets and additional formats can follow actual teacher demand.

**Acceptance:** A teacher can download the intended session or monthly/semester report from its context without reconstructing filters or calculating totals manually; included records, pending exceptions, dates, and denominators are clear.

**Sources:** [../app/reports/reports-client.tsx](../app/reports/reports-client.tsx); [../lib/domain/report-filters.ts](../lib/domain/report-filters.ts); [../lib/data/exports.ts](../lib/data/exports.ts); [../app/teacher/session/[id]/session-client.tsx](../app/teacher/session/[id]/session-client.tsx).

## 5. One-Click Reporting Specification

Minimum pilot report contract to agree with the college:

| Output | Required content |
| --- | --- |
| Session attendance register | College, teacher, program, batch, semester, class, session date/time, full roster, roll/name, final or pending result, and authorized review details |
| Monthly/semester student summary | Roll/name, total eligible sessions, verified/manual present count, absent count, unresolved count, resolved denominator, and percentage |
| Detailed data sheet | Full matching attendance rows with stable class date, distinct submission/review timestamps, and reasons; no raw coordinates |
| Export metadata | Applied filters, institution timezone, generated-at time, source/exported counts, and whether pending/unfinalized sessions are included |

Use $\text{percentage}=100\times\text{resolved present}/(\text{resolved present}+\text{absent})$. Unverified records are excluded from the denominator until reviewed but must be displayed as unresolved. Return an unavailable percentage rather than zero when there are no resolved results. Do not advertise subject-wise attendance: sessions currently have no subject reference.

## 6. Verification Results

| Check | Result |
| --- | --- |
| npm test | PASS: 17 tests in four files |
| npm run lint | PASS |
| npm run typecheck | PASS |
| npm run build | PASS: optimized production build and route generation |
| npm audit --omit=dev | FAIL: 12 dependency vulnerabilities, including one critical and two high |
| Database collection/index metadata | PASS: all 13 declared collections exist; strict validators match; all 29 managed indexes present |
| Anonymous protected pages | PASS: student, teacher, admin, and reports redirect to sign-in |
| Anonymous selected APIs | PASS: identity, check-in, and export endpoints return 401 |
| Production demo endpoint | PASS: returns 404; demo sign-in control is absent |
| Invalid auth JSON | FAIL: returns 500 |
| PDF font encoding | FAIL: selected Hindi and Chinese names cannot be encoded with the current standard font |
| CSV formula handling | FAIL: the actual csvCell helper quotes but does not neutralize formula-leading input |
| Invalid latitude classification | FAIL: a local latitude=360 input produces PRESENT_VERIFIED; endpoint schemas lack latitude bounds |
| Homepage layout/assets | PASS within scope: no horizontal overflow at 390/768/1280 pixels; hero asset loaded |
| Sign-in mobile layout | PASS within scope: no horizontal overflow at 390 pixels; Google button visible |
| Policy/health routes | /privacy, /terms, and /api/health return 404; /docs exists but is only a brief explainer |
| Local security response headers | Specified headers absent; production edge/proxy configuration unverified |

**Not verified:** Real Google authentication, authenticated role workflows, real-device GPS behavior, protected-page mobile layouts, WCAG conformance, concurrency, 300-student load, actual TTL deletion, backups/restoration, key rotation, production domain/TLS, billing/quota limits, and hosting isolation. No authenticated account was impersonated, and no real attendance records were inspected or modified.

## 7. Ordered Implementation Plan

### Phase A - Security and attendance correctness

**Owners:** Engineering lead; designated college administrator for enrollment policy.

- Patch/triage dependency advisories (F01).
- Implement expiry finalization, duplicate-session protection, and consistent deadlines (F02, F05).
- Establish approved student enrollment and durable suspension/deactivation rules (F03, F04).
- Complete GPS failure/manual/rejection flows and input/abuse protections (F06, F10).
- Add focused integration/concurrency tests for these changes (F12).

**Exit criterion:** The app can create exactly one intended session, admit only its authorized roster, finish it without an open browser, and produce auditable outcomes under failures and retries.

### Phase B - Reporting and academic continuity

**Owners:** Engineering lead; two representative teachers; college academic administrator.

- Fix complete totals/exports, date handling, Unicode PDFs, and spreadsheet safety (F07, F08).
- Agree and deliver the college's minimum session/monthly summary template (F16).
- Provide rollover and profile/class correction procedures (F09).
- Enforce the agreed correction policy and review marketing claims (F15, F16).

**Exit criterion:** Teachers obtain a complete, scoped report without re-entering attendance or recalculating totals; historical data survives catalog/term changes.

### Phase C - Staging and operational launch gates

**Owners:** Deployment/operator owner; privacy/legal owner; support owner.

- Establish committed source, CI, isolated staging, and representative authenticated test users (F12).
- Complete privacy/college agreements and support/request channels (F11).
- Verify hosting, Firebase, MongoDB sizing, backups, alerts, headers, keys, and rollback (F13).
- Run real-device and representative classroom load tests.

**Exit criterion:** The service can be deployed, restored, monitored, and supported safely, with approved policies and measured acceptance results.

### Phase D - Supervised pilot, then expansion

**Owners:** Pilot college sponsor; selected teachers; support owner.

- Start with one approved roster and a small number of teachers/classes.
- Compare CollegeBox results to the college's existing register during an agreed validation period.
- Measure time saved, successful check-ins, exception rate, incorrect/missing results, and report usefulness.
- Resolve pilot issues before increasing college/class count.
- Add self-service administration only when it removes a demonstrated operator bottleneck (F14).

Engineering time cannot be responsibly estimated from compilation alone. Estimate each work item after choosing the college enrollment policy, correction policy, export template, hosting tier, and test class size.

## 8. Production Deployment Checklist

- [ ] Choose the pilot college, authorized roster, target class size, expected peak concurrency, and support owner.
- [ ] Establish a reviewed release commit and lockfile; add CI for lint, typecheck, tests, build, and dependency review. Do not commit local credentials.
- [ ] Create separate Firebase projects/resources and MongoDB databases for staging and production; prevent previews from using production secrets.
- [ ] Configure Google provider and exact authorized domains; verify invitation/sign-in on Android Chrome and iPhone Safari.
- [ ] Set browser Firebase values at build time and server-only Admin/MongoDB/encryption credentials through the hosting secret manager. Do not rely on a developer's local service-account file in hosted production.
- [ ] Set and validate APP_BASE_URL to the canonical HTTPS production origin; bind first-admin links to exact college-approved emails and share privately.
- [ ] Select supported Node/runtime and India-near compute/database regions; configure connection pools/timeouts and hosting execution limits from load results.
- [ ] Provision a transaction-capable Atlas deployment, least-privilege credentials, network access controls, backups, and operational alerts.
- [ ] Apply schema/index setup to the correct database; apply only migrations required by its actual version and test them on a restored copy first.
- [ ] Import only verified real college catalogs/rosters. Do not run test-catalog or demo-teacher seed commands against production.
- [ ] Enable and test the session-expiry finalizer; verify that repeated runs are harmless.
- [ ] Configure HTTPS, DNS, security headers, log redaction, health checks, and uptime/error alerts. Protect invitation tokens and auth/location data from logs.
- [ ] Test complete CSV/XLSX/PDF exports, institution-local dates, Unicode names, and semester-sized data.
- [ ] Approve privacy notices, terms, college data responsibilities, attendance/backup retention, minors policy, and access/deletion request handling.
- [ ] Demonstrate backup restore, application rollback, and encryption-key recovery/rotation with a named operator.
- [ ] Complete the two-college isolation, concurrency, mobile, and load acceptance tests; obtain college sign-off before collecting routine attendance.

## 9. Pilot Acceptance Criteria

Targets below are derived from the requirements or recommended as launch gates; they are not measured results from this audit.

| Area | Acceptance criterion |
| --- | --- |
| Teacher setup | Median setup under 30 seconds with the actual college catalog |
| Student completion | At least 90% of eligible students complete check-in within two minutes; remaining students have an auditable fallback |
| Check-in latency | Representative check-ins complete within two seconds after GPS is available under the agreed load |
| Session completion | Expired sessions finalize automatically; absent conversions occur exactly once |
| Concurrency | Test documented 300 near-simultaneous check-ins before approving classes of that size; include competing close/retry cases |
| Isolation | Zero successful cross-college or other-teacher session reads/writes in the integration test matrix |
| Roster integrity | Only college-authorized students participate; deactivation cannot be undone by self-onboarding |
| Review | No unverified result is silently counted as verified/manual present; approve/reject decisions are audited |
| Reporting | Export counts and calculated totals match an independent reference register; no silent caps, missing names, or shifted class dates |
| Export usability | Typical agreed report generated within 30 seconds and usable without spreadsheet reconstruction |
| Exceptions | Measure indoor GPS unverified rate; aim below the documented 10% target after calibration, without hiding failures |
| Privacy | Collection notices, data-request channel, retention/expiry behavior, and college agreement verified |
| Operations | Named support response, uptime/error alerting, tested recovery, and rollback available |

## 10. What Does Not Need To Delay A Focused Pilot

Native apps, biometric integration, facial recognition, paid plans, ERP integrations, email/SMS/push notifications, an offline self-check-in system, and a large platform-admin portal are not necessary to prove the core value. College setup can remain operator-assisted if that service is explicit and reliable. Student correction requests can initially use a documented college support process, provided permissions, reasons, auditability, and marketing accurately reflect that choice.

The immediate objective is narrower: **authorized students, one reliable attendance session, graceful exceptions, correct records, and a teacher-ready download without dedicated biometric hardware.** Public expansion should follow evidence that this workflow remains reliable and useful in real classrooms.