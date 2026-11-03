# Production Deployment

**Hosting decision (19 October 2026):** the app runs on **Vercel** (Mumbai, `bom1`). Scheduled jobs run from a **Cloudflare Worker Cron Trigger** that calls the app's protected cron endpoints every minute. `vercel.json` therefore declares only the region and no Vercel crons, so the same configuration deploys on Vercel Hobby or Pro.

## Release Gates

Use Node 22 or newer (CI uses Node 24). Run `npm ci`, `npm run lint`, `npm test`, `npm run build`, `npm run typecheck`, and `npm audit --omit=dev --audit-level=high`. Production UUID advisories remain moderate and concern v3/v5/v6 buffer APIs; the inspected ExcelJS/gaxios paths use v4. Reassess this exception on dependency updates. Do not force an ExcelJS/Firebase downgrade to silence audit output.

Run `npm run check:deployment` against the intended deployment environment. It checks only configuration presence/shape, not ownership of domains, credentials, backup health, legal approval or tenant isolation. Do not set `PRIVACY_REVIEW_APPROVED=true` merely to pass a check.

## Environment And Database

1. Create isolated staging and production Firebase projects and transaction-capable Atlas databases. Vercel Preview deployments must never inherit production secrets; scope each variable to the Production, Preview or Development environment in Vercel.
2. Configure Google authentication and authorized domains (the production domain and, for staging, its own domain). Set all browser Firebase values before building; store Admin credentials and MongoDB/encryption secrets as Vercel environment variables. Local service-account paths are development-only.
3. Set `APP_BASE_URL` to the canonical HTTPS origin, `CRON_SECRET` to a random secret of at least 32 characters, and `SUPPORT_EMAIL` to a monitored address. Obtain approval of the notices, minors policy and college data agreement.
4. Every state-changing API request must send an `Origin` equal to `APP_BASE_URL`. Serve the app from that single origin and redirect any alias (for example `www.` or the `*.vercel.app` URL) to it, otherwise sign-in and other mutations return 403.
5. Back up an existing database. Apply only migrations needed for its actual version on a restored staging copy first. Apply `npm run db:schema` before deploying this release; it creates all 18 collections, their validators and the 54 managed indexes, including the lab-group enrollment index, the regularization `groupId` index, the partial same-phone `deviceHash` index on attendance records and the two partial unique student enrollment-number indexes (memberships and active roster invites) and the two partial unique staff employee-ID indexes (memberships and active teacher invites). Existing sessions without a type are read as lectures, and existing student profiles and invites without an enrollment number, and staff profiles saved before `normalizedEmployeeId`, stay valid; no data migration is needed. When the teacher Excel import merges, run `MONGODB_DB=collegebox_staging npm run db:schema` against staging before deploying it.
6. Before creating the open-slot index in an existing database, reconcile overlapping OPEN sessions through authorized closure; do not arbitrarily discard historical data. Expired sessions should be finalized.
7. CollegeBox is invite only: a Google account that has no invitation, membership or operator access is refused at sign-in. Create real colleges only at the operator page `/internal/add-new-college`, which invites the first administrator; college self-application was removed, and `/platform` only reviews applications already pending. Provision operators with `npm run db:create-platform-operator -- --email <address>`; they do not need to sign in first (the account is pre-created with a placeholder uid and linked by email on first sign-in). Do not run the test-catalog seed script in production.

## Setting Up Lab Groups

Run `npm run db:schema` against the database first; the strict validators reject lab-group fields until it has been applied. Lab groups are optional: a class without groups runs lectures and whole-class labs as before.

1. An administrator opens **Academics → Lab groups** (`/admin/academics/lab-groups`) and chooses a class of an active batch; groups apply to the batch's current semester.
2. Add up to 12 groups per class, each with a name and a short code (for example `G1`, `G2`, `G3`). A group that students or past labs use cannot be removed; rename it instead.
3. Assign students one by one, or use **Auto-split into N groups**, which divides the class evenly by roll number (60 students → 20/20/20; 61 → 21/20/20).
4. Alternatively, fill the optional **Lab group** column (the group code) in the Excel roster import, or `labGroups` per class in the catalog import. An unknown code in the roster sheet blocks the import (`LAB_GROUP_CONFLICT`).
5. Groups carry into the next semester when the batch advances. Before the pilot, check that every student has a group; the teacher's start screen warns when some students of a class have none, because they are left out of group-lab rosters.

## Optional Email Delivery

Attendance notifications are optional; without them students still see the Class is live card. To enable them, generate a key pair once with `npx web-push generate-vapid-keys` and set `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT` (the site address, such as `https://collegebox.vercel.app`, or a `mailto:` support address) in each environment, then redeploy. Keep the same pair afterwards: changing it invalidates every student's subscription, and they must turn notifications on again. Apply `npm run db:schema` first so the `userDevices` collection and its indexes exist.

Email is optional; without it every invitation flow shows a copyable one-time link. To enable Resend delivery set `RESEND_API_KEY`, `EMAIL_FROM` (a verified Resend sender), `EMAIL_ENCRYPTION_KEY` (32+ characters) and `APP_BASE_URL`. For delivery status, point a Resend webhook at `https://<APP_BASE_URL>/api/v1/email/webhook` and set `RESEND_WEBHOOK_SECRET`. Queued messages are sent by the `send-emails` cron endpoint below. `check:deployment` does not yet validate these variables.

## Scheduling: Cloudflare Cron

Two endpoints must be called every minute with `Authorization: Bearer <CRON_SECRET>`:

| Endpoint | Purpose |
| --- | --- |
| `GET /api/v1/cron/finalize-sessions` | Closes up to 100 expired sessions per call and marks non-submitters absent. Returns `hasMore` when a backlog remains. |
| `GET /api/v1/cron/send-emails` | Sends queued emails (only needed when email is enabled). |

Authorized reads (session view, reports, session start) also finalize expired sessions, so a missed minute does not lose data, but the scheduler is still required for timely absences.

Create a Worker in the Cloudflare dashboard (or with Wrangler) outside this repository:

```js
// worker.js
const PATHS = ["/api/v1/cron/finalize-sessions", "/api/v1/cron/send-emails"];

export default {
  async scheduled(_controller, env, ctx) {
    const headers = { authorization: `Bearer ${env.CRON_SECRET}` };
    ctx.waitUntil(Promise.all(PATHS.map(async (path) => {
      const response = await fetch(`${env.APP_BASE_URL}${path}`, { headers });
      if (!response.ok) console.error(`Cron ${path} failed with ${response.status}`);
    })));
  },
};
```

```toml
# wrangler.toml
name = "collegebox-cron"
main = "worker.js"
compatibility_date = "2026-10-01"

[triggers]
crons = ["* * * * *"]

[vars]
APP_BASE_URL = "https://collegebox.example"
```

Store the secret with `npx wrangler secret put CRON_SECRET`; never put it in a URL, `[vars]` or logs. Use a separate Worker (or separate secret) per environment. Check the Worker's cron logs in Cloudflare after deploying.

## Rate Limiting On Vercel

Anonymous requests (for example the sign-in exchange, limited to 10 per minute) are keyed by `x-vercel-forwarded-for`. Students on one college Wi-Fi usually share a public IP, so a whole class signing in within the same minute can receive 429 responses. Ask students to sign in before class, and load-test sign-in from a shared network before the pilot. Outside Vercel, set `TRUST_PROXY=true` only behind a proxy that overwrites forwarded headers; otherwise all anonymous requests share one bucket.

All downloads and uploads are Excel (XLSX) only, including the student and teacher roster imports, their templates and the post-import invitation-link lists; CSV is not offered anywhere. PDF downloads were removed, and any other `format` (including `pdf` or `csv`) returns 400. XLSX exports stream their data without a row cap and preserve names in any script. Colleges that need paper copies print from Excel. Verify the actual college names and report template. Large summary groups and report queries still require load testing against the hosting tier.

## Monitoring And Alerts

- **Errors.** Server errors (page renders, route handlers, the API guard's 503s) and browser errors (uncaught errors, crashed pages) are saved in `errorEvents`, grouped by page and message per day, kept 30 days, with email addresses and long ids/tokens removed. Operators see them on `/platform/pilot`.
- **Error alerts.** Set `ALERT_WEBHOOK_URL` in Vercel to a Slack, Discord or Google Chat incoming webhook. Each new kind of error is posted once an hour at most, with how many times it happened that day. The dashboard shows whether alerts are on.
- **Uptime.** An outage can't report itself, so watch `/api/health` from outside: in UptimeRobot (free), add an HTTP(s) monitor for `https://<your domain>/api/health` every 5 minutes, alerting the same chat or your email. It returns 503 when MongoDB is unreachable or production configuration is incomplete.
- **Scheduler.** The dashboard flags sessions still open five minutes after they should have closed, which means the Cloudflare cron has stopped.
- **Funnel tracking.** `userMilestones` holds one document per person with the first time they reached each phone-only step (setup screen, location, notifications, install prompt); `funnelCounters` holds daily counts of failures and refusals by reason (check-in, sign-in, invitation links), kept 120 days. Invitations record `openedAt` when the link is opened in a browser. Nothing goes to third parties. Both appear on `/platform/pilot/<college>`.
- Adding `errorEvents`, `userMilestones` and `funnelCounters` (and the invitation `openedAt` field) needs `npm run db:schema` against each database before the release that uses them.

## Recovery And Operations

- Monitor `/api/health`, which returns only a generic state and is unavailable when production configuration is incomplete or MongoDB is unreachable. Add alerts for scheduler failures, API error rates, export failures and database capacity.
- Restrict Atlas/network credentials to application needs and separate migration/operator credentials. Vercel functions do not have fixed egress IPs on standard plans; if the Atlas access list cannot be narrowed, use strong credentials, TLS and Atlas auditing, and record that decision. Encrypt backups and record who can restore them.
- Test a backup restore and deployment rollback before collecting routine attendance. Record the release/schema version, incident owner and support response procedure.
- The current location encryption implementation uses one key/version. Preserve its secret securely for recovery. Rotating it without a compatible key-ring migration makes existing location evidence unreadable; do not rotate blindly during active sessions. Versioned key rotation remains a follow-up.
- Review log redaction: never record ID/session tokens, invitation links, private keys or raw locations. Confirm backup deletion and attendance retention in the college agreement.
- Semester advancement is available in Academics. Close the batch's sessions first; only its next active semester is allowed. Historical enrollments/results are retained, and students' lab groups are copied to the new semester. Teachers can change their own sessions' records only until the batch advances; after that, corrections need an administrator. Outstanding student invitations still point at the old semester and must be reissued after advancing. Catalog changes and student class/roll corrections remain operator-assisted and require an audited procedure.

## Pilot Sign-Off

Complete real Android/iPhone Google sign-in and GPS tests, a same-phone check-in test (a second student on one phone must go to review), low-accuracy/denied-location fallback, two-college permission checks, rollover, actual report comparison and the agreed peak class load. The disposable integration tests do not replace these checks. Keep a fallback register and a named support operator. Obtain college and privacy approval before public enrollment; do not enable minors without an approved process.
