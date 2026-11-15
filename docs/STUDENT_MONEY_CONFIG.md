# Student money config

`config/student-money.json` controls the **first credit line waitlist**:

- **The banner:** a slim link on the student home screen, the Profile page, or both. It has no buttons.
- **The "first credit line" screen** (`/student/credit`) that the banner opens. It explains the vision (a first credit line on UPI for students new to credit, on the way to an AI-native bank), and its **Join the waitlist** button records the student's interest.

The file controls who sees them, where, and every word they show. To change any of it, edit the file. No code change is needed.

> **Version 2 (November 2026):** the old `copy` section was replaced by `banner` and `page`. A hosted copy in the old shape is rejected (the dashboard says so) and the bundled copy is used, so paste the new file into the gist.

## Where the app reads it from

1. **Hosted copy (optional):** if `STUDENT_MONEY_CONFIG_URL` is set, the app fetches that URL. It checks for changes **every 5 minutes**, so you can edit without a deploy.
2. **Bundled copy:** this repository's `config/student-money.json`. It is used when the variable isn't set, or when the hosted copy can't be loaded or fails validation.

A broken edit to the hosted file never breaks a page. The app logs a warning in Vercel's logs and keeps using the bundled copy.

### Host it free on a GitHub Gist

1. Go to <https://gist.github.com>, signed in to the GitHub account that should own the config.
2. Name the file `student-money.json`, paste in the contents of `config/student-money.json`, and choose **Create secret gist**. A secret gist isn't listed publicly, but anyone with its link can read it. The file holds no secrets.
3. Open the gist, click **Raw**, and copy the URL.
4. Remove the long revision id from the URL, so it always serves the latest version:
   `https://gist.githubusercontent.com/<user>/<gist-id>/raw/student-money.json`
5. In Vercel, under Settings → Environment Variables, set `STUDENT_MONEY_CONFIG_URL` to that URL, then redeploy once.

After that, edit the gist in the browser. Changes reach students within about 5–10 minutes: 5 minutes from the app's cache, plus up to about 5 more from GitHub's.

Any other host that serves the JSON over HTTPS also works, for example Cloudflare R2, or Firebase Hosting from your existing Firebase project.

## Rules

All settings are under `creditWaitlist`.

| Setting | Meaning |
|---|---|
| `enabled` | `false` hides the banner everywhere. |
| `rules.showOn` | Where the banner appears: `"home"` (below the attendance on the student home), `"profile"`, or both. An empty list shows it nowhere. |
| `rules.onlyInstitutions` | College ids. When the list isn't empty, only these colleges see the banner. |
| `rules.hideForInstitutions` | College ids that never see the banner, even if they're in `onlyInstitutions`. This is how a college opts out. |
| `rules.startsAt` / `rules.endsAt` | ISO dates with a time zone, e.g. `"2026-12-01T00:00:00+05:30"`. `null` means no limit. |
| `rules.minAge` | Minimum age, worked out from the date of birth on the student's profile. Students without a date of birth don't see the banner. Default 18. |
| `rules.rolloutPercent` | Share of students (0–100) who see the banner. Each student always gets the same answer. |
| `consentVersion` | Saved with every sign-up, together with the exact consent text. **Change it whenever you change `copy.consent`.** |
| `banner.*` | The banner's badge, title, one-line body, link text, and the label shown once the student has joined. |
| `page.hero` | The screen's badge, two-line headline (`titleAccent` is the second line, in the sunrise gradient), intro, the label on the card, and up to 3 floating payment chips. The card shows the student's own name. `topbarTag` is the "✦ AI-native" pill on the right of the top bar. `aiLabel` and `aiLines` (1 to 6 phrases) make the hero line that types out what the AI will do, e.g. "CollegeBox AI explains every charge in plain words". |
| `page.join` | The join button, the consent line under it, and the "You're on the waitlist" text. **The consent line is saved with every sign-up: change `consentVersion` whenever you change it.** |
| `page.problem` / `steps` / `perks` | The sections' headings and text. `problem.loop` has exactly 3 steps. Perks take an `icon`: one of `qr`, `receipt`, `bell`, `trending`, `sparkles`, `languages`, `wallet`, `shield`, `lock`, `check`, `message`, `scale`, `eye`, `landmark`, `gauge`, `fingerprint`, `cpu`. |
| `page.vision` | The "AI-native bank" panel: heading and text, an `engine` diagram (the `core` label in the middle, a `caption` under it, and 3 to 6 `modules`, each an `icon` and short `label`, spaced evenly round the core and lit up one after another), and up to 4 `points` under `pillarsTitle`, each with an `icon`. |
| `page.magicPay` | The "Magic Pay" section (paying with your face or palm): `explore` is the quiet link to the Magic Pay page; `eyebrow`, `title` and `titleAccent` (in the gradient), `body`, exactly 3 `steps`, the 3 things you no longer need (`without`, crossed out one by one) and the `withYou` label, up to 3 `promises`, a `note` about approvals, and the kiosk `screen` texts (`idle`, `scanning`, `merchant`, `amount`, `speed`, `chipLive`). The kiosk animation loops every 8 seconds. |
| `page.roadmap` | "How we'll get there": 2 to 5 stages, each with `when` (e.g. "First", "Next"), `title` and `body`. The first stage is highlighted as the current one. |
| `magic.*` | The Magic Pay page (`/student/credit/magic-pay`), sharing the same waitlist and audience rules: `brandTag` (top bar), `hero`, the `wallet` visual (label, balance, top-up line and amount, "ready" line, exactly 3 `banks`, up to 4 `payments` that drift past), `places` (2 to 4, each with an `icon`, text and a `demo` payment), exactly 3 `steps`, `reach` (how it gets to every counter; up to 3 items), `security` (up to 6), `faq`, `closing`, `disclaimer`, and `loader` (the loading screen's line; the loader always uses the bundled copy so it shows instantly). New icons: `store`, `car`, `train`, `ticket`, `smartphone`, `scanface`, `hand`, `snowflake`, `zap`. |
| `page.trust` | Up to 4 promises, each with an `icon` from the same list. |
| `page.faq` | Questions and answers. An answer may contain `{supportEmail}`; it's filled from the `SUPPORT_EMAIL` setting, and that question is hidden until it's set. |
| `page.closing` / `disclaimer` | The closing "Be first in line" block and the small print at the bottom. Keep the disclaimer: CollegeBox isn't a bank and doesn't lend. |

College ids are the 24-character `_id` values of the `institutions` collection.

The server checks the same rules again when a student joins, so a hidden banner can't be joined. Students outside the rules who open `/student/credit` directly are sent to their home screen.

**Leaving:** there's no leave button in the app. A student who changes their mind writes to support (the "Changed your mind?" question). Mark them as left with:

```
db.creditWaitlist.updateOne({ userId: ObjectId("…") }, { $set: { status: "LEFT", leftAt: new Date(), updatedAt: new Date() } })
```

**Text limits:** the config check rejects text over its length limit, so the banner and screen stay tidy on phones. The limits are in `lib/student-money/config.ts`.

## Waitlist data

Sign-ups go to the `creditWaitlist` collection, one row per student:

- `status`: `JOINED` or `LEFT`.
- `consentVersion` and `consentText`: what the student agreed to.
- `joinedAt` and `leftAt`.

The **Credit waitlist** tab of the operator dashboard (`/platform/waitlist`) shows:

- totals, the join rate (joined ÷ students who can see the card) and week-on-week change;
- sign-ups per day for the last 30 days;
- a per-college table, the latest 50 sign-ups, and a split by consent version;
- which config is live (hosted or bundled) and, if the hosted file is failing, why.
