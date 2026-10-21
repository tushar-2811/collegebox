# CollegeBox.com Design Consistency Guide

| Field | Value |
| --- | --- |
| Document status | MVP implementation baseline |
| Product | CollegeBox.com |
| Release | MVP |
| Related documents | [PRD](./PRD.md) · [TRD](./TRD.md) |
| Visual reference | [The Whole Truth Foods](https://thewholetruthfoods.com/) |
| Last updated | 9 September 2026 |

## 1. Purpose

This document is the visual and interaction source of truth for CollegeBox. It translates the playful, candid editorial energy of The Whole Truth Foods into an original attendance product that remains clear, trustworthy, and accessible.

The reference informs design principles only. CollegeBox must not copy the reference site's logo, product photography, illustrations, proprietary fonts, written copy, food-related motifs, or exact page compositions.

## 2. Brand direction

### 2.1 Product personality

CollegeBox should feel like:

- A friendly classroom organiser rather than institutional software.
- Honest and direct about attendance, verification, and privacy.
- Energetic enough for students without becoming childish.
- Efficient and dependable for teachers and administrators.
- Playful on landing and celebration surfaces, calmer during critical workflows.

Three words define the experience: **clear, candid, lively**.

### 2.2 Reference qualities to adapt

The reference site uses:

- Oversized condensed headlines with short, confident statements.
- Large areas of warm white space.
- Deep ink text with a berry accent.
- Monospace or typewriter-style supporting copy.
- Hand-drawn underlines, arrows, circles, and annotations.
- Asymmetric editorial compositions.
- Colorful cards with strong category identities.
- Pill-shaped outline actions.
- A simplified mobile header and persistent mobile navigation.

CollegeBox applies those qualities to education using original campus, notebook, clock, checkmark, report, classroom, and location motifs.

### 2.3 Balance rule

Use fun where it builds confidence or orientation. Use restraint where the user is making a consequential decision.

| Surface | Playfulness level | Guidance |
| --- | --- | --- |
| Landing page | High | Large type, editorial composition, original doodles, expressive copy |
| Onboarding | Medium | Friendly guidance with structured forms and clear progress |
| Student dashboard | Medium | Colorful summaries with plain attendance facts |
| Teacher session setup | Low-medium | One expressive heading; controls remain calm and predictable |
| Live attendance | Low | Prioritise roster state, timer, errors, and close-session safety |
| Reports and administration | Low | Dense information, consistent tables, minimal decoration |
| Success confirmation | Medium-high | Short celebratory moment without obscuring status |
| Error, privacy, or destructive action | Low | Plain language, conventional controls, no jokes |

## 3. Brand system

### 3.1 Logo direction

The MVP wordmark should use **CollegeBox** as one word. The logo direction is compact, bold, and slightly editorial, paired with one original checkmark, notebook-tab, or open-box motif.

- Do not imitate The Whole Truth wordmark.
- Keep the logo readable at 24 px height.
- Provide horizontal, compact-square, monochrome, and reversed variants.
- Do not use the logo as a loading animation.
- Until an approved logo asset exists, render a text wordmark in the display typeface without an improvised icon.

### 3.2 Color tokens

The palette uses warm paper, deep ink, berry, and indigo as the core identity. Pastels organise supporting content without competing with attendance states.

| Token | Hex | Use |
| --- | --- | --- |
| `--color-paper` | `#FFFDF8` | Default page background |
| `--color-surface` | `#FFFFFF` | Cards, sheets, dialogs |
| `--color-ink` | `#162033` | Primary text, primary button, strong borders |
| `--color-ink-muted` | `#536078` | Secondary text |
| `--color-border` | `#D9DDE5` | Default borders and dividers |
| `--color-berry` | `#B33F6A` | Brand accent, underline, selected editorial detail |
| `--color-berry-dark` | `#812948` | Berry hover and strong berry text |
| `--color-indigo` | `#5A4EE6` | Focus, links, selected navigation, neutral progress |
| `--color-sky-soft` | `#DDF2FF` | Informational card background |
| `--color-mint-soft` | `#DDF3E0` | Positive card background |
| `--color-sun-soft` | `#FFD767` | Attention card background |
| `--color-coral-soft` | `#FF9C66` | Warm editorial card background |
| `--color-success` | `#237A57` | Verified and approved text/icons |
| `--color-warning` | `#935400` | Unverified and pending text/icons |
| `--color-danger` | `#C33D49` | Absent, rejected, destructive action |
| `--color-focus` | `#5A4EE6` | Keyboard focus ring |

Rules:

- Default text uses ink on paper or white.
- Berry, indigo, success, warning, and danger meet WCAG AA contrast on paper.
- Pastels always use ink text; never place white text on a pastel.
- Do not communicate attendance status through color alone.
- Avoid gradients in the MVP.
- Use one dominant accent per surface.

### 3.3 Attendance status mapping

Status styling is invariant across dashboards, sessions, tables, PDFs, and exports.

| Product status | Text/icon | Background | Required icon and label |
| --- | --- | --- | --- |
| Present — Verified | Success | Mint soft | Circle-check + “Verified present” |
| Present — Unverified | Warning | Sun soft | Triangle-alert + “Needs review” |
| Present — Manually Verified | Indigo | Sky soft | User-check + “Manually verified” |
| Absent | Danger | White or pale danger tint | Circle-x + “Absent” |
| Not marked | Ink muted | Neutral surface | Circle-dashed + “Not marked” |
| Pending correction | Indigo | Sky soft | Clock-3 + “Correction pending” |

The same words must be used everywhere. Avoid abbreviated labels such as “P”, “UV”, or “MV” unless a full accessible label is also present.

### 3.4 Typography

Use at most three downloaded font families:

| Role | Typeface | Weights | Purpose |
| --- | --- | --- | --- |
| Display | Barlow Condensed | 600, 700, 800 | Hero statements, page titles, large metrics |
| Interface | Inter | 400, 500, 600, 700 | Navigation, controls, forms, tables, body copy |
| Editorial mono | IBM Plex Mono | 400, 500, 600 | Supporting statements, timestamps, codes, small data moments |

Load fonts through the framework font loader so assets are bundled and layout shift is minimised. Use system fallbacks when a font fails.

Suggested type scale:

| Style | Desktop | Mobile | Family and use |
| --- | --- | --- | --- |
| Marketing display | 88/0.92 | 56/0.94 | Barlow Condensed 700–800 |
| Product page title | 56/1.0 | 40/1.0 | Barlow Condensed 700 |
| Section title | 44/1.05 | 32/1.05 | Barlow Condensed 700 |
| Card title | 24/1.15 | 22/1.15 | Inter 700 |
| Large metric | 48/1.0 | 40/1.0 | Barlow Condensed 700 |
| Body | 16/1.55 | 16/1.55 | Inter 400 |
| Body strong | 16/1.5 | 16/1.5 | Inter 600 |
| Label | 14/1.3 | 14/1.3 | Inter 600 |
| Editorial support | 16/1.55 | 15/1.5 | IBM Plex Mono 400 |
| Code/timer | 24/1.1 | 22/1.1 | IBM Plex Mono 600 |

Rules:

- Large condensed text is for short statements, never paragraphs.
- Interface labels never use the display or handwritten style.
- Avoid all caps except tiny overlines and short table headers.
- Minimum mobile body size is 16 px.
- Use tabular numerals for timers, attendance totals, and percentages.

### 3.5 Hand-drawn accents

Original hand-drawn assets may include underlines, loops, arrows, checkmarks, sparkles, notebook strokes, and location trails.

- Use at most two decorative accents in one viewport.
- Use berry or ink linework with an intentionally imperfect stroke.
- Do not place decoration behind form controls or critical data.
- Decorative lettering must not contain information unavailable in text.
- Create and approve these as real design assets; do not approximate them with emoji, ASCII, improvised inline SVG, or CSS shapes.
- Do not reuse hand-drawn assets from the reference website.

### 3.6 Iconography and imagery

- Use Lucide as the functional icon family at 1.75–2 px stroke.
- Always pair unfamiliar icons with text.
- Do not use emoji as functional icons.
- Illustration subjects are college-specific: classroom, clock, notebook, student ID, location pin, teacher desk, report sheet, and progress chart.
- Photography, when used, should show candid Indian college environments with natural light and real diversity.
- Do not use food imagery, packaging compositions, or product photography inspired by the reference.
- All generated or commissioned imagery requires original art direction and usage rights.

## 4. Layout system

### 4.1 Spacing

Use a 4 px base scale:

`4, 8, 12, 16, 24, 32, 48, 64, 96, 128`

- Product controls generally use 8–16 px internal spacing.
- Cards use 20 px mobile and 24 px desktop padding.
- Major marketing sections use 64–128 px vertical spacing.
- Dense admin tables use 12–16 px row padding.
- Do not compress touch targets to make more data fit.

### 4.2 Grid and containers

- Maximum marketing content width: 1,200 px.
- Maximum product content width: 1,280 px.
- Marketing desktop: 12-column grid with 24 px gutters.
- Product desktop: role navigation plus a responsive 12-column content area.
- Mobile page gutters: 16 px.
- Tablet page gutters: 24 px.
- Desktop page gutters: 32 px.

### 4.3 Breakpoints

| Name | Width | Behavior |
| --- | --- | --- |
| Mobile | `< 640 px` | Single column, bottom navigation, full-width actions |
| Large mobile | `640–767 px` | Wider cards, still single-column primary flow |
| Tablet | `768–1023 px` | Two-column summaries, compact product navigation |
| Desktop | `1024–1279 px` | Sidebar or top navigation, multi-column dashboards |
| Wide | `>= 1280 px` | Full grid within max-width container |

### 4.4 Shape, border, and elevation

| Token | Value | Use |
| --- | --- | --- |
| `--radius-control` | `10px` | Inputs, compact buttons |
| `--radius-card` | `16px` | Product cards and sheets |
| `--radius-panel` | `24px` | Marketing feature panels |
| `--radius-pill` | `999px` | Status chips and expressive outline CTA |
| `--border-default` | `1px solid #D9DDE5` | Product surfaces |
| `--border-strong` | `2px solid #162033` | Selected editorial cards |
| `--border-accent` | `2px solid #B33F6A` | Accent CTA and annotation |

Product surfaces use subtle elevation. Editorial cards may use a single 4 px hard offset shadow, but never in dense tables, dialogs, or attendance controls.

## 5. Navigation patterns

### 5.1 Marketing navigation

- Desktop uses a white top bar with wordmark, three to five links, and one clear Google sign-in CTA.
- Mobile uses a compact header with menu, centred wordmark, and sign-in/profile action.
- A narrow ink announcement strip may carry one product promise, such as “Attendance in under two minutes.”
- Do not use rotating announcements in the MVP.

### 5.2 Product navigation

Navigation changes by role while retaining the same shell.

**Student mobile:** Home · Mark attendance · History · Profile

**Teacher mobile:** Home · Start attendance · Sessions · Reports

**Administrator mobile:** Home · People · Academics · Reports

Desktop uses a left navigation rail with equivalent destinations. The current section uses indigo and a visible text label. Critical actions such as **Start attendance** remain visually prominent without changing location between screens.

## 6. Component language

### 6.1 Buttons

| Variant | Style | Use |
| --- | --- | --- |
| Primary | Ink fill, paper text, 48 px minimum height | Main product action |
| Accent outline | Paper fill, 2 px berry border, berry text, pill shape | Expressive marketing or secondary CTA |
| Secondary | White fill, default border, ink text | Supporting action |
| Ghost | Transparent, ink text | Low-emphasis toolbar action |
| Destructive | Danger fill, white text | Confirmed destructive action only |

Rules:

- Mobile primary actions are full width when part of a linear flow.
- Every button has default, hover, active, focus, disabled, and loading states.
- Loading labels describe the action, such as “Starting session…” rather than “Loading…”.
- Icon-only buttons require accessible names and 44 × 44 px targets.
- Destructive confirmation buttons never use playful copy.

### 6.2 Inputs and selectors

- Minimum control height: 48 px.
- Labels remain visible above the field; placeholders are examples, not labels.
- Help and error copy appears directly below the related control.
- Selected values use ink; placeholder text uses ink-muted.
- Location permission is requested only after a clear explanation and user action.
- Program, batch, semester, and class selectors support search when lists are long.
- Student onboarding uses cascading catalog controls in the order registered college, program, domain, batch, and class. The active semester appears as a read-only result of the batch selection.
- Registered college is one searchable combobox, not a search field followed by a second selector. Its results show only approved colleges, and typed text is never treated as a submitted college value until the person selects a result.
- Dependent selectors remain disabled until their parent is selected, show a specific loading label, and clear when the parent changes.
- Batch labels always show the start and end years.
- Active-semester copy explains that the college controls this value; students cannot change it.

### 6.3 Cards

**Editorial card:** pastel or color-band surface, bold condensed title, one original illustration, short supporting text.

**Metric card:** pastel surface, plain label, large tabular value, secondary count or trend.

**Action card:** white surface, strong border, icon, one-sentence explanation, button.

**Roster row/card:** compact white surface, student identity, roll number, status chip, timestamp, and contextual action.

Avoid placing every section inside a card. White space and editorial grouping should carry much of the hierarchy.

### 6.4 Data visualisation

- Use horizontal bars, simple lines, and labelled counts before circular gauges.
- Always show the exact percentage and numerator/denominator.
- Unverified count appears beside the calculation, not hidden in a tooltip.
- Charts have an equivalent table or accessible summary.
- Never rely on color alone; use labels, icons, and patterns where series overlap.
- Avoid 3D charts, decorative gradients, and misleading truncated axes.

### 6.5 Tables

- Tables are used on tablet and desktop for rosters, audits, and detailed reports.
- Mobile transforms priority columns into stacked record cards.
- Headers may remain sticky in long tables.
- Row actions live in a consistent final column.
- Bulk actions appear only after selection.
- Empty tables explain what will populate them and provide the next relevant action.

### 6.6 Dialogs, sheets, and notices

- Mobile uses bottom sheets for filters and non-destructive quick actions.
- Desktop uses centred dialogs with a maximum 560 px width.
- Closing attendance and rejecting an unverified check-in require explicit confirmation.
- Privacy and location notices use calm information panels, not alarming modal copy.
- Toasts confirm non-critical success; critical results remain visible in the page state.

## 7. Screen patterns

### 7.1 Landing page

The landing page is the most expressive surface.

- Hero: oversized condensed promise on the left and an original college attendance collage on the right.
- Primary copy: “Take attendance. Keep the class.” or an approved equivalent.
- Supporting copy uses short monospace statements.
- Include one berry underline or annotation around the key benefit.
- Follow with a three-step story: teacher starts, students check in, reports stay ready.
- Show student, teacher, and administrator outcomes as distinct colorful editorial cards.
- Close with a Google sign-in CTA and private-data reassurance.

### 7.2 Google sign-in and onboarding

- Use a focused single-column flow with one question group per step.
- Keep the Google button conventional and recognisable.
- Display progress as text (“Step 2 of 4”) and a bar.
- Explain that valid registered-catalog student onboarding is approved immediately for the pilot.
- Use an original notebook/checklist illustration only on wide layouts.
- Validation is inline and never clears previously entered data.
- Academic choices come only from the registered college catalog; onboarding provides no “Other” or free-text academic option.
- Staff invitation pages show the college and role before Google sign-in. Email-bound links show the required account; first-administrator links clearly explain that possession of the one-time link grants access.
- Staff profile completion asks only for full name, designation, optional employee ID, and optional phone number.

### 7.3 Student dashboard

- Lead with overall attendance and unresolved count.
- Use colorful class cards with exact present/resolved totals.
- Keep **Mark attendance** visible in the primary navigation and as a contextual CTA when a session is active.
- Show a plain empty state when no session is available; do not encourage repeated GPS checks.
- Attendance below a college threshold is informative, not shaming.

### 7.4 Student check-in

The sequence is deliberately linear:

1. Confirm program, batch, semester, and exact class.
2. Scan or enter rotating code.
3. Explain and request location.
4. Submit.
5. Show a persistent result.

The result screen uses the invariant status mapping. A verified result may include one subtle checkmark flourish. An unverified result must explain that the teacher will review it and must not look like an error or absence.

### 7.5 Teacher session setup

- Default date and active college catalog choices are visible before interaction.
- Program, batch, active-semester, class, and attendance-window controls form one compact group.
- The class selector includes its domain label; the teacher does not select a separate domain.
- Location quality appears as plain text with retry control.
- **Start attendance** is the only primary action.
- Degraded location is explained before the teacher confirms starting.

### 7.6 Live attendance session

- Top area: class, program/batch/semester context, countdown, and close action.
- QR and six-digit code are large, high contrast, and readable across a classroom.
- Roster summary shows verified, needs review, and not marked counts.
- The roster refresh indicator shows “Updated just now” or an exact recent time.
- **Close attendance** is distinct from the primary dark button and requires confirmation.
- Decorative elements are removed from the QR/code and roster region.

### 7.7 Reports and administration

- Lead with filters and exact totals, then visual summaries, then detailed records.
- Export actions use three explicit, equally weighted CSV, Excel, and PDF controls below the active filters and matching record count.
- Admin configuration uses predictable forms and tables rather than editorial layouts.
- Audit history prioritises actor, change, reason, and time.
- Date of birth and gender never appear in attendance reports.

## 8. Content design

### 8.1 Voice

CollegeBox copy is:

- Short and direct.
- Friendly without slang that may age poorly.
- Honest about uncertainty.
- Respectful to both students and teachers.
- Never accusatory about location or attendance.

### 8.2 Example language

| Situation | Preferred | Avoid |
| --- | --- | --- |
| Session starts | “Attendance is live for 5 minutes.” | “Let’s catch the bunkers!” |
| Verified check-in | “You’re marked present.” | “Boom! You crushed attendance.” |
| Unverified | “Your check-in needs teacher review.” | “Suspicious location detected.” |
| Location denied | “We couldn’t access your location. You can still ask your teacher to verify you.” | “Location failed.” |
| No active session | “There isn’t an active session for this class.” | “Nothing here!” |
| Closing session | “Students who have not checked in will be marked absent.” | “End it now?” |
| Export success | “Your report is downloading.” | “Magic complete!” |

### 8.3 Formatting rules

- Use sentence case for headings, buttons, tabs, and labels.
- Use “attendance”, not “attendence”.
- Use “sign in”, not “login”, as an action.
- Use “College administrator”, “Teacher”, and “Student” consistently.
- Display dates in the institution timezone using an unambiguous format such as `25 Aug 2026`.
- Display time with local context, such as `10:32 AM IST`.

## 9. Motion and feedback

- Button and control transitions: 120–160 ms.
- Card hover/focus: 160–200 ms.
- Sheet and dialog entrance: 180–240 ms.
- Skeleton or progress feedback appears after 300 ms.
- Hand-drawn underline reveal may be used once in a marketing viewport.
- Do not animate attendance percentages on every dashboard load.
- QR codes change without rotation, zoom, or flourish.
- Respect `prefers-reduced-motion`; remove non-essential movement and use opacity-only feedback.
- Never delay an attendance result to make an animation finish.

## 10. Accessibility requirements

- Meet WCAG 2.1 AA.
- Maintain at least 4.5:1 text contrast and 3:1 large-text/control contrast.
- Use 44 × 44 px minimum touch targets.
- Provide visible 3 px indigo focus rings with 2 px paper offset.
- Support 200% browser zoom without horizontal scrolling in core flows.
- Preserve logical heading order and landmark structure.
- Announce check-in results, code errors, roster updates, and form errors to assistive technology.
- Do not time out users while they are reading a location or privacy explanation.
- Provide a non-scanning six-digit code alternative to QR.
- Provide text/table equivalents for all charts.
- Test mobile Chrome and Safari, keyboard-only use, VoiceOver, and a Chromium screen reader.

## 11. Design implementation contract

- This file is the source of truth for visual tokens and interaction patterns.
- Tokens must be implemented as semantic CSS custom properties and mapped into the styling framework.
- Components consume semantic tokens; product code must not introduce arbitrary hex colors for covered roles.
- Shared buttons, fields, status chips, cards, navigation, dialogs, tables, and charts live in reusable component modules.
- Attendance status labels and colors are centralised in one typed mapping.
- Core components include Storybook or an equivalent local component catalogue before multi-page implementation expands.
- Visual regression captures cover 390 px, 768 px, and 1280 px widths.
- Accessibility tests run against the component catalogue and critical end-to-end screens.
- Original logo, illustration, and doodle assets require a documented source and approval before use.

## 12. Cross-document requirement map

| Requirement | PRD source | TRD implementation | Design rule |
| --- | --- | --- | --- |
| Mobile-first responsive PWA | PRD §12 | TRD §2–3 | §4–7 |
| Google-only sign-in | PRD §6 | TRD §4 | §7.2 |
| Role-based privacy | PRD §5 and §11 | TRD §5 and §10 | §5 and §7 |
| 30-metre verification | PRD §8 | TRD §7 | §3.3 and §7.4–7.6 |
| Unverified review | PRD §7–8 | TRD §7.7 | §3.3 and §7.4–7.6 |
| Five-minute default session | PRD §7 | TRD §7.1 | §7.5–7.6 |
| Five-second roster freshness | PRD §12 | TRD §2 and §11 | §7.6 |
| CSV, Excel, and PDF export | PRD §9 | TRD §8–9 | §7.7 |
| No email, SMS, or push notifications | PRD §4 and §10 | TRD §2 and §4 | In-app states in §6–8 |
| WCAG 2.1 AA | PRD §12 | TRD §12–14 | §10–11 |
| Private raw location | PRD §11 | TRD §10 | Plain-language disclosure in §6.6 and §7 |

## 13. Design acceptance checklist

Before a screen is ready for implementation or release:

1. It uses approved semantic tokens and type styles.
2. It is recognisably CollegeBox and does not reproduce reference-site assets.
3. Its primary action is visually unambiguous.
4. Attendance state uses the approved label, icon, and color combination.
5. It remains usable at 390, 768, and 1280 px widths.
6. It supports keyboard navigation, visible focus, and screen-reader names.
7. No critical content is communicated by color, illustration, or motion alone.
8. Loading, empty, permission-denied, low-accuracy, error, success, and disabled states are designed.
9. Location and privacy language matches the PRD.
10. Dates, time, percentages, and attendance totals use consistent formats.
11. The screen uses no unapproved copied, improvised, or placeholder visual assets.
12. Visual regression and accessibility checks pass before release.
