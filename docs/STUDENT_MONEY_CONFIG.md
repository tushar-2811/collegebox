# Student money config

`config/student-money.json` controls two student features:

- **First credit line waitlist:** an opt-in card on the student's Profile page and the Money page.
- **Money basics:** short lessons with a quiz at the end, on `/student/money`, plus a card on the student home screen.

The file controls who sees each feature and every word it shows. To change either feature, edit the file. No code change is needed.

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

| Setting | Applies to | Meaning |
|---|---|---|
| `enabled` | both | `false` hides the feature everywhere. |
| `rules.onlyInstitutions` | both | College ids. When the list isn't empty, only these colleges see the feature. |
| `rules.hideForInstitutions` | both | College ids that never see the feature, even if they're in `onlyInstitutions`. This is how a college opts out. |
| `rules.startsAt` / `rules.endsAt` | both | ISO dates with a time zone, e.g. `"2026-12-01T00:00:00+05:30"`. `null` means no limit. |
| `rules.minAge` | waitlist | Minimum age, worked out from the date of birth on the student's profile. Students without a date of birth don't see the card. Default 18. |
| `rules.rolloutPercent` | waitlist | Share of students (0–100) who see the card. Each student always gets the same answer. |
| `rules.showOn` | waitlist | Where the card appears: `"money"` (the Money page), `"profile"`, or both. |
| `rules.showOnHome` | Money basics | Shows the Money basics card on the student home screen. |
| `consentVersion` | waitlist | Saved with every sign-up, together with the exact consent text. **Change it whenever you change `copy.consent`.** |

College ids are the 24-character `_id` values of the `institutions` collection.

The server checks the same rules again when a student joins the waitlist, so a hidden card can't be joined. Leaving the waitlist always works.

## Lessons

Each lesson has:

- `id`: lowercase letters, numbers and hyphens, unique. Don't rename an id once it's live: students' progress is stored under it.
- `emoji`.
- `accent`: one of `indigo`, `berry`, `mint`, `sun`, `sky`, `coral`.
- `title`, `tagline` and `minutes`.
- 1–6 `slides`, each with `big` (a short headline) and `text`.
- `quiz`:
  - `question`.
  - 2–4 `options`.
  - `answer`: which option is correct, counted from 0 (0 is the first option).
  - `explain`: shown once the student finds the right answer.

**Coins:** a student earns `coinsPerCorrect` coins for a lesson when they get its quiz right first time. `levels` names the student's level for each coin total. Progress is kept on the phone only and is never sent to the server.

**Text limits:** the config check rejects text over its length limit, so the cards stay tidy on phones. The limits are in `lib/student-money/config.ts`.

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
