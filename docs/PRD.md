# CollegeBox.com Product Requirements Document

> Status (26 October 2026): this document describes the product as built, including invite-only access for every account with Excel student and teacher roster imports and required student enrollment numbers (§6.2–§6.4, §7.1), subject-wise student regularization requests and teacher regularization of their own sessions all semester (§7.7), a required subject and a required Lecture/Lab type on every attendance session, lab groups (§7.8), one phone per check-in (§7.3), a progress state while signing out (§12), indoor-tolerant location verification (§8.1), and semester-wise student reports and teacher class reports with Excel (xlsx) downloads only — PDF downloads were removed (§9). Requirements that are not yet built are marked **Planned**; the main ones are administrator escalation of regularization requests (see [Corrections plan](CORRECTIONS_PLAN.md)), rotating codes, saved room locations (see [Geofencing options](GEOFENCING.md)), an in-app QR scanner, an admin audit-log view, and account-data access/deletion workflows. Hosting and release gates are in [Deployment](DEPLOYMENT.md).

| Field | Value |
| --- | --- |
| Document status | MVP implementation baseline |
| Product | CollegeBox.com |
| Release | MVP |
| Market | India-first, multi-college |
| Business model | Free product for MVP |
| Related documents | [TRD](./TRD.md) · [Design consistency guide](./DESIGN.md) · [Geofencing options](./GEOFENCING.md) |
| Last updated | 26 October 2026 |

## 1. Executive summary

CollegeBox is a mobile-first web application that replaces manual classroom roll calls and spreadsheet-based attendance reporting. An approved teacher selects an active program, batch, semester, exact class, and the subject being taught in their college and opens a short attendance session. Approved students from that exact class check in from their phones using the session's six-digit classroom code (typed, or opened from the QR code with the phone camera) and their current location. CollegeBox evaluates their proximity to the teacher, records the result, and sends uncertain submissions to the teacher for review.

Students receive transparent subject- and semester-wise attendance dashboards. Teachers and college administrators receive controlled reporting and one-click Excel downloads. Individual attendance and location data are private and role-based; they are not publicly accessible.

## 2. Problem statement

In a one-hour college class, manual attendance can consume 10–15 minutes. Teachers then repeat more manual work at the end of each month or semester to calculate totals and prepare reports. The current process:

- Reduces teaching time.
- Creates avoidable calculation and transcription errors.
- Makes it difficult for students to know their current attendance.
- Produces inconsistent reporting between teachers and departments.
- Provides little traceability when attendance is corrected.

## 3. Product goals and success measures

### 3.1 Goals

- Reduce the time required to initiate and complete attendance.
- Automatically maintain class-wise and semester-wise totals.
- Give students timely access to their own attendance records.
- Provide teachers and administrators with accurate, exportable reports.
- Make every manual decision or correction traceable.
- Support multiple colleges without exposing one institution's data to another.

### 3.2 MVP success measures

| Measure | Target |
| --- | --- |
| Median teacher session setup time | Under 30 seconds |
| Students completing check-in | At least 90% within two minutes |
| Median student check-in time | Under 20 seconds after opening the session |
| Reduction in attendance administration time | At least 80% |
| Typical report generation time | Under 30 seconds |
| Unverified-location rate after calibration | Under 10% |
| Cross-college data exposure | Zero incidents |
| Audited overrides and corrections | 100% |

## 4. Scope

### 4.1 Included in the MVP

- Google-only authentication.
- Multi-college account and permission model.
- Invite-only access: only invited people, existing college members, and platform operators can sign in.
- Platform-operator college creation and college administrator provisioning (college self-application and student self-enrolment were removed).
- Administrator roster import (Excel, .xlsx) that issues exact-email student invitations for a fixed program, batch, domain, and class.
- Administrator teacher import (Excel, .xlsx) that issues exact-email teacher invitations with the teacher's details prefilled for onboarding.
- One-time administrator and exact-email staff invitations with direct catalog-based class attendance.
- Academic terms, programs, duration-based batches, embedded domains/classes, and subjects, imported as a catalog, plus semester advancement.
- A required subject, chosen from the program's active subjects, and a required type (Lecture or Lab) on every attendance session.
- Lab groups within a class (for example G1, G2, G3), so a lab can be held for one group at a time.
- Time-limited attendance sessions.
- One fixed six-digit classroom code per session, also shown as a QR code that opens the check-in page. Rotating codes and an in-app QR scanner are Planned.
- Teacher and student location capture.
- One phone per check-in: a second student checking in from the same phone in a session goes to teacher review.
- 30-metre proximity evaluation (with a 50-metre location-accuracy limit) and an unverified fallback.
- Manual attendance and exception review.
- Student, teacher, and administrator dashboards.
- Excel (xlsx) report downloads only (PDF and CSV are not offered for any download or upload; roster imports and the private invitation-link list an administrator downloads after an import are Excel too).
- Audited teacher and administrator review changes.
- Subject-wise student regularization requests for sessions marked absent, decided by the session's teacher, and teacher regularization of their own sessions during the current semester (administrator escalation is Planned — see [Corrections plan](CORRECTIONS_PLAN.md)).
- Optional transactional email (Resend) for invitations and decisions on pending college applications, with a copyable-link fallback.
- Automated 30-day deletion of precise location evidence.
- A responsive CollegeBox design system shared by all roles and workflows.

### 4.2 Excluded from the MVP

- Native iOS and Android applications.
- Subscription billing and payment collection.
- Public attendance reports or anonymous sharing links.
- Facial recognition, biometrics, Bluetooth, or device attestation (the one-phone check uses only a random browser cookie; see [Geofencing options](GEOFENCING.md)).
- College ERP, LMS, timetable, payroll, or examination integrations.
- Automated guardian-consent workflows.
- Offline student self-check-in.
- SMS, push notifications other than the optional "attendance is open" notification (§10), and email beyond invitations and college-application updates.
- A guarantee that browser-based GPS spoofing can always be detected.

## 5. Users and permissions

### 5.1 Student

A student can:

- Sign in with Google after a college invites them, and complete their profile by adding date of birth and gender.
- Check in to an eligible, active attendance session.
- View only their own attendance history.
- Request regularization of absences in their current semester, one subject at a time, covering several absent classes in one request (see §7.7).
- View a semester-wise attendance report for any semester they have been enrolled in, and download it (Excel) for their own records only.

### 5.2 Teacher

A teacher can:

- Start attendance for any active program, batch, active semester, and class in their college, for one of that program's active subjects, as a lecture or as a lab (for the whole class or one lab group).
- Start and close attendance sessions.
- View a live session roster.
- Review unverified check-ins.
- Record manual attendance with a reason.
- Change a record of a session they conducted to manually present or absent, with a reason, while that session's semester is still the batch's active semester (there is no seven-day limit).
- Mark several absent students present at once for their own sessions of one class and subject (**Mark present**, §7.7).
- Approve or reject regularization requests for sessions they conducted, several at a time (§7.7).
- View and export only sessions they conducted, with one exception: the class semester report (§9.2) covers every subject of one class for one semester, including other teachers' sessions, and every download of it is audited.

### 5.3 College administrator

A college administrator can:

- Configure the institution's academic structure.
- Invite teachers one at a time or from an Excel sheet, deactivate teachers, and configure the academic catalog.
- Approve, reject, deactivate, and reactivate student memberships, and import a student roster that issues invitations.
- Advance a batch to its next semester, or tick several batches, preview each one (next semester, students, open student invitations, and anything blocking it), and advance the ready ones together; open student invitations move to the new semester so their links keep working.
- Set up lab groups for a class and assign students to them (§7.8).
- View all institution attendance reports.
- Change any attendance result, including records from past semesters; administrator actions require a sign-in within the last 30 minutes.
- Decide student regularization requests (Planned; today only the session's teacher decides them, and an administrator can change the record directly).
- Access the institution's audit history (Planned; audit events are recorded but there is no admin view yet).
- Export institution-level records.

### 5.4 CollegeBox administrator

A CollegeBox administrator (a *platform operator*, provisioned with `npm run db:create-platform-operator`, which pre-creates the account so the person need not have signed in first) can:

- Create a college, its catalog, and an email-bound first-admin invitation at `/internal/add-new-college`; this is the only way to add a college.
- Approve or reject institution applications submitted before self-application was removed, at `/platform`, optionally emailing the applicant; approval issues a first-admin invitation.
- Suspend an institution or compromised account (Planned; no product UI yet).
- Access operational metadata required for support and security.

CollegeBox administrators do not use student attendance data for ordinary product operation. Teachers and college administrators receive application permissions, never direct database access.

## 6. Academic and identity model

### 6.1 Academic hierarchy

CollegeBox uses the following hierarchy:

`Institution -> Program -> Domains -> Classes`, with program-owned semesters, duration-based batches, and subjects.

Each program defines its duration in years, complete semester sequence, domain list, the classes available under each domain, and its subject catalog. A subject has a name and code—for example, `Operating Systems (OS-2212)`—and belongs to the program rather than a domain, semester, or class. Every attendance session records the one active program subject the teacher chose, so attendance is reported per subject as well as per class. Every new session is also either a **Lecture** or a **Lab**; a class may be split into up to 12 lab groups (for example G1, G2, G3) so a lab can run for one group (§7.8). Sessions recorded before the type existed are treated as lectures. A batch derives its end year as `startYear + program.durationYears` and points to exactly one current semester.

### 6.2 Account and membership rules

- CollegeBox is invite only. A Google account may sign in only with an invitation link, an open invitation for its email, an existing membership in a college (in any status), or platform-operator access. Anyone else is told "You are not invited by any college" and no account is created; the sign-in screen always offers the Google account chooser so they can switch accounts. An older signed-in account with nothing sees a "Not invited yet" page.
- One Google identity creates one CollegeBox user account.
- Roles and memberships are institution-specific.
- A person holds exactly one membership, and therefore one role, in each college. They may belong to several colleges and switch the active college.
- CollegeBox creates the first administrator through a high-entropy one-time link that may optionally be bound to an exact Google email.
- College administrators invite later teachers and administrators through one-time links bound to an exact Google email.
- Students join only through an administrator's roster invitation; there is no student self-registration.
- Deactivated or rejected students cannot re-enrol themselves in the same college.
- A college roll number and a university enrollment number must each be unique within an institution (among memberships and among active invitations).
- A staff employee ID must be unique within an institution, ignoring case (among staff memberships and among active teacher invitations).
- Deactivated memberships cannot start sessions, check in, or access new reports.

### 6.3 Student onboarding information

An invited student confirms these details, which come from the administrator's roster sheet and invitation and are shown read-only:

- Full name.
- Email address (the invited Google account).
- College roll number.
- University enrollment number.
- College, course/program, batch, current semester, domain or specialization, and class.
- Lab group, when the roster assigned one.

The student adds only:

- Date of birth.
- Gender, with self-description and "Prefer not to say" options.

Gender is optional; date of birth is required. If a prefilled detail is wrong, the screen tells the student to ask the college administrator to correct it. Student onboarding never creates or edits institution or academic catalog records. The earlier self-onboarding form, with its searchable **Registered college** picker, was removed.

### 6.4 Student enrolment state

- **Draft:** The student accepted a roster invitation but has not yet added date of birth.
- **Pending:** A self-onboarding submission made before self-registration was removed waits for a college administrator in `/admin/people`; no new pending submissions are created.
- **Approved:** An administrator approved the submission, or the student accepted a roster invitation and added date of birth and gender. Only approved students can participate in exact-class sessions.
- **Rejected:** An administrator rejected the submission.
- **Deactivated:** Historical records remain subject to the college's retention policy, but new participation is blocked.

Roster invitations come from an administrator Excel (.xlsx) import (up to 100 students, 200 KB) for an exact program, batch, domain, and class. The downloadable template has the columns **Roll number**, **Enrollment number**, **Full name**, **Email**, and an optional **Lab group** (the group code), formatted as text so leading zeros survive. Columns may be in any order, and headers are matched ignoring case, spaces, and punctuation, with common aliases such as "Roll No.", "Enrolment No", "Name", and "Group"; blank rows are skipped, and a repeated email, roll number, or enrollment number within the file rejects it. An unknown lab group code blocks the import. A dry run flags each row (ready, roll-number conflict, enrollment-number conflict, access conflict, already registered, placement conflict, already invited, invitation conflict, lab group conflict) before invitations are issued by email or as copyable links; after issuing, the administrator can download the private links as an Excel file (Roll number, Enrollment number, Full name, Email, Invitation link, Expires). Approval does not weaken server-side catalog validation, roll- and enrollment-number uniqueness, exact-class checks, or tenant isolation.

Teacher invitations can also come from an administrator Excel (.xlsx) import (up to 100 teachers, 200 KB) in **Admin → People**, above the student import; administrators are still invited one at a time. The downloadable template has the columns **Full name**, **Employee ID**, **Phone number**, **Email**, and **Designation**, all required, matched the same way (aliases such as "Name", "Emp ID", and "Mobile"); a repeated email or employee ID within the file rejects it. A dry run flags each row (ready, already registered, already invited, access conflict, invitation conflict, employee ID conflict) before invitations are issued; the private links download as an Excel file (Full name, Employee ID, Designation, Phone number, Email, Invitation link, Expires). A teacher invited this way finds name, designation, and phone number prefilled at staff onboarding and may correct them; the phone number is required and the employee ID is fixed to the administrator's value.

## 7. Core product flows

### 7.1 Institution setup

1. A platform operator verifies the institution outside the product.
2. The operator creates the college at `/internal/add-new-college`, which issues an email-bound one-time link for its first administrator (emailed when email is configured, otherwise copied). Colleges can no longer apply themselves: `/college/register` only explains that CollegeBox is invite only, and `/platform` still reviews applications submitted earlier.
3. The first administrator accepts the link and completes their profile.
4. The administrator configures programs with duration, embedded domains/classes, semesters, batches, and subjects.
5. The administrator invites teachers, one at a time or from an Excel sheet; approved teachers use the active catalog directly.
6. The administrator imports student rosters, which invite each student to their exact class.

The institution provides its academic catalog as a nested setup payload containing programs, imported by an administrator at `/admin/setup`, by an operator, or with the `db:import-catalog` CLI. Each program contains its duration, semester sequence, domains with classes, and batches with a start year and active semester number. CollegeBox derives each batch end year from program duration. Programs embed bounded domain/class catalogs with stable IDs; semesters and batches remain separate collections so attendance and historical records remain referentially safe.

### 7.2 Teacher starts attendance

1. The teacher signs in on a phone or computer.
2. CollegeBox shows active programs from the teacher's college.
3. Today's date and the institution timezone are selected automatically.
4. The teacher selects a program, active batch, the batch's active semester, and an exact class; the class's domain is derived automatically.
5. The teacher chooses the subject from the program's active subjects. There is no default; a program without active subjects shows "This program has no active subjects yet. Ask your college administrator to add subjects to the academic catalog." and cannot start a session.
6. The teacher chooses **Lecture** or **Lab**; there is no default. For a lab, the teacher also chooses a lab group of the class or **Whole class**. If some students of the class have no lab group, the screen warns that they will not be on a group lab's roster.
7. The teacher chooses an attendance window between one and 15 minutes; the default is five minutes.
8. CollegeBox watches the teacher's location for up to eight seconds, shows live "Improving accuracy · ±X m" progress, and keeps the most accurate reading. If the captured reading is weaker than ±50 m, CollegeBox warns that students cannot be verified and offers **Capture again**; the teacher may still start (check-ins then go to review) or use manual mode.
9. The teacher starts the session. A retried start returns the same session. A teacher can have only one open session at a time, in any class. A class can have only one open session at a time, except that labs for different lab groups (for example G1 and G2 with different teachers) may run side by side; a lecture or whole-class lab blocks every other session of the class, and a group lab blocks a lecture, a whole-class lab, and another session for the same group. A refused start says who holds the class and until when, and links a teacher back to their own running session.
10. CollegeBox snapshots the currently approved class roster. A group lab includes only students whose current-semester enrolment is in that lab group; a lecture or a whole-class lab includes the whole class.
11. CollegeBox displays the session's fixed six-digit code and a QR code that opens the check-in page with the code filled in. Rotating codes are Planned.
12. The live session page shows the subject under the class name with a Lecture/Lab chip (for example "Lab · G1"), and the live roster updates as students submit check-ins.
13. The teacher closes the session early or it closes automatically when the window ends.

If the teacher's location is unavailable, the teacher may start a manual (degraded) session by giving a reason. The interface identifies the session as manual; student submissions continue with the classroom code but are recorded as unverified and require teacher review.

### 7.3 Student marks attendance

1. An approved student opens an eligible active session.
2. The student selects **Mark attendance**.
3. The student scans the QR code with the phone camera app or enters the six-digit code. An in-app scanner is Planned.
4. CollegeBox watches the student's location for up to eight seconds and keeps the most accurate reading.
5. The student submits the check-in.
6. CollegeBox validates the account, enrolment, session, code, submission time, and duplicate status.
7. CollegeBox calculates the distance from the teacher and evaluates location quality.
8. The student immediately sees **Present — Verified** or **Present — Unverified**, with the session's subject, its Lecture/Lab chip, and the class beneath it.

**One phone per check-in.** The first check-in from a browser sets a random device cookie that holds nothing personal and is not tied to the account. If a second student checks in to the same session from the same phone, that check-in is recorded as **Present — Unverified** for teacher review, and the roster shows "Same phone as <roll number>". The first student is unaffected. This catches casual proxying (one student checking in friends); a private window, cleared cookies, or another browser produces a new token, so it does not stop determined cheating. The privacy page explains this check under "Device check".

**Class is live.** While a session for the student's class is open and they have not checked in, the student home shows a card ("Operating Systems · Lecture is open · 3:42 left") with a **Check in** button that opens the check-in at the location step without typing the code; location is still checked as above. The card refreshes every 20 seconds. A teacher can tick **Students must type the code** when starting a session or switch it on during the session (audited as `SESSION_CODE_REQUIREMENT_CHANGED`); the card then says **Enter code**, and a check-in sent without the code is refused.

**After checking in**, the result screen shows the student's new attendance in that subject and type this semester and how many more classes they can miss against the college minimum ("Operating Systems · Lecture: now 86.0% · You can miss 3 more and stay at 75% or above"). For a check-in in review, it shows the figure once approved.

**Poor network.** If the check-in cannot reach the server, the screen shows **Waiting for network…** and keeps the attempt on the phone. It is resent when the phone comes back online and every 10 seconds, with a fresh location reading if the saved one is more than 90 seconds old. If an earlier attempt already got through, the student sees **Your attendance is recorded**. Retrying stops 30 seconds after the session closes, with advice to ask the teacher to mark them present.

A valid classroom code with denied or unavailable student location creates an unverified submission; the student is offered **Submit for teacher review**. An invalid or expired code does not create an attendance record.

### 7.4 Session closing

- A teacher may close an open session at any time.
- CollegeBox automatically closes the session at the end of its configured window, through a once-per-minute scheduled job and whenever an authorized user next reads the session.
- Students who did not submit are recorded as absent when the session closes.
- Unverified submissions remain pending and are not converted to absences automatically; until the teacher approves them, reports count them as absent (§8.2).
- A closed session cannot accept new self-check-ins or be reopened.
- Accidental duplicate sessions must be prevented for the same class, semester, teacher, and overlapping time window.

### 7.5 Unverified review

The teacher's review queue displays:

- Student identity and roll number.
- Submission time.
- Calculated distance, when available.
- Teacher and student location accuracy, when available.
- The reason the submission requires review.

The teacher can mark the submission manually present or absent. Both require a reason. The product shows distance and accuracy rather than exposing raw coordinates in the ordinary teacher experience.

### 7.6 Manual fallback

A teacher can manually record attendance when a legitimate student cannot complete digital check-in because of device, connectivity, accessibility, or location failure. The teacher must select or enter a reason. The result is **Present — Manually Verified** and generates an audit event.

### 7.7 Attendance regularization

A student who was marked **Absent** in classes they actually attended can ask the session's teacher to mark them present. The request is called a regularization request. Independently of requests, a teacher can change the records of their own sessions, and a college administrator can change any record, to manually present or absent with a reason; every change is audited.

**Who may change a record.** A teacher may change records of sessions they conducted for as long as that session's semester is still the batch's active semester; once the batch advances, only an administrator can change them. The earlier seven-day teacher limit has been removed, because absences are often discovered weeks later and the session's own teacher is the right person to correct them. The live roster shows the edit button only when the server says the signed-in user may edit that record.

#### Student requests (subject-wise)

1. On the student dashboard (`/student`), the semester table has one row per subject and type (Lecture or Lab). A row shows **Regularize (n)** when it has eligible absences. A record is eligible when it is Absent, the session is closed, the session belongs to the student's current semester, fewer than two requests exist for it, and nothing is pending for it. There is no day limit within the current semester. `/student/history` still offers **Request regularization** for a single session.
2. **Regularize (n)** opens the **Regularize** page (`/student/regularize`, also in the student navigation and linked from History) filtered to that subject. The page lists the current semester's classes grouped by day, newest first, each with time, subject, Lecture/Lab, teacher and status (Present, Regularized, Awaiting teacher review, Absent, Request pending, Declined twice). A **Date** picker limited to the semester's class dates shows every class held that day; without a date the list shows only absences that can still be regularized (a checkbox shows all classes). A **Subject** filter narrows either view.
3. The student ticks absences (individually or **Select all absences** for a day), across days and subjects, up to 60, and gives one reason of 10–500 characters. CollegeBox creates one request per subject and type, so lectures and labs, and each subject's teacher, are still reviewed separately; the confirmation lists each subject and its class count, and the result names the requests sent. (A request made directly through the API without the page's split option must still cover one subject and type.)
4. The request is all-or-nothing: if any ticked class is no longer eligible, nothing is created and the student sees which classes failed.
5. Each class in the request is still tracked separately, so the limit of two requests per class is unchanged. While a class waits, its history row shows **Regularization pending**.
6. Only the teacher who conducted the sessions decides, from **Requests** (`/teacher/requests`, **Student requests** tab). Each student request appears as one card with a checkbox per session. **Approve … and mark present** marks the ticked sessions Present — Manually Verified with the reason "Regularized: <student reason>"; **Reject** requires a note of 2–200 characters, which the student sees as "Teacher declined: <note>". A teacher may approve some sessions of a request and reject others.
7. After one rejection the student may request that class again once (**Request again**). A second rejection is final.
8. If a teacher or administrator changes the record directly while a request is pending, the request is closed automatically and counts as one of the two requests.

#### Teacher regularization (**Mark present**)

1. On `/teacher/requests`, the **Mark present** tab lets a teacher pick a class, subject, and type (and lab group, for labs) that they taught.
2. CollegeBox lists the Absent and awaiting-review records from the teacher's sessions of that choice in the current semester, grouped by student with dates.
3. The teacher ticks students or individual sessions (with **Select all**), gives one reason of 2–160 characters, and confirms. Up to 200 records are changed at once.
4. Each record becomes Present — Manually Verified with the reason "Regularized by teacher: <reason>" and is labelled **Regularized**. Pending student requests for those records are closed. If any record changed in the meantime, nothing is saved.
5. Marking a student present on a closed session from the live roster's review also counts as a teacher regularization; marking them absent again removes that label.

#### Rules for both

- Every request, decision, and resulting record change records the actor, timestamp, previous value, new value, and reason.
- Administrator decisions on requests (for example after a teacher rejection or inactivity), student withdrawal of a pending request, requests on unverified records, supporting documents, and email notifications are Planned — see [Corrections plan](CORRECTIONS_PLAN.md).

### 7.8 Lectures, labs, and lab groups

Many colleges teach a subject as lectures to the whole class and as labs to smaller groups that take turns. CollegeBox therefore records every session as a **Lecture** or a **Lab**, and lets a class be split into lab groups.

1. An administrator opens **Academics → Lab groups** (`/admin/academics/lab-groups`) and chooses a class of an active batch in its current semester.
2. The administrator adds, renames, or removes groups (up to 12 per class, each with a name and a short code such as G1). A group that any enrolment or session uses cannot be removed.
3. The administrator assigns each student to a group, or uses **Auto-split into N groups**, which divides students evenly by roll number (60 students → 20/20/20; 61 → 21/20/20). Groups can also come from the roster sheet's **Lab group** column or the catalog import.
4. A student's lab group is stored per semester and is carried into the next semester when the batch advances.
5. A teacher starting a lab chooses one group or **Whole class**. A group lab's roster contains only that group's students.

**How lab attendance is counted.** A student's lab total counts only the lab sessions they were on the roster for, that is, their own group's labs and any whole-class labs. CollegeBox does not divide the class's lab count by the number of groups. Dividing would be wrong whenever groups have different numbers of labs (for example G1 had 8 labs and G3 had 7 because of a holiday), when a make-up lab is held for one group, when a student changes group mid-semester, or when a lab is held for the whole class. Counting each student's own rostered labs gives every student the correct denominator in all these cases. The class semester report shows how many labs each group held (for example "held: G1 8 · G2 8 · G3 7") and notes that each student's lab total counts only their group's labs.

## 8. Attendance rules

### 8.1 Attendance results

| Result | Meaning | Reporting treatment |
| --- | --- | --- |
| Not marked | Session is still open and no result exists | Not final |
| Present — Verified | Within 30 metres, and both teacher and student location accuracy are 50 metres or better | Present |
| Present — Unverified | Proximity or location quality could not be confirmed, or another student already checked in to the session from the same phone | Counted as absent until the teacher approves it; also shown separately as awaiting review |
| Present — Manually Verified | Authorized teacher or administrator confirmed presence | Present |
| Absent | No submission at close, or an unverified claim was rejected | Absent |
| Regularization pending | A student's regularization request is waiting over an Absent result | Absent until the teacher approves; shown with a pending label |
| Regularized | The teacher approved a regularization request, or marked the student present for their own session (**Mark present** or a roster review of a closed session) | Present (stored as Present — Manually Verified) with a Regularized label |

### 8.2 Percentage calculation

`Attendance percentage = present / classes held x 100`

- Present counts Present — Verified and Present — Manually Verified records (manually verified includes regularized records).
- Classes held counts every finalized record of the student, that is, every closed session they were on the roster for. Students who joined a class later are not penalised for sessions held before they joined.
- Lectures and labs are counted separately per subject. A student's lab total counts only the labs they were rostered for (their own group's labs and whole-class labs); there is no division by the number of groups (§7.8).
- Check-ins awaiting teacher review (Present — Unverified) count as absent until the teacher approves them.
- Dashboards and reports must show the number of classes awaiting review beside the percentage.
- Open sessions (Not marked) are not counted.
- Reports must preserve the session roster captured when attendance began. Later class enrolments do not create retroactive absences.

### 8.3 Idempotency and conflicts

- One student can have only one attendance record per session.
- Repeated taps and network retries cannot create duplicate attendance.
- The first accepted self-check-in is retained; later student submissions are rejected.
- Teacher or administrator changes occur through the review action, a teacher-approved regularization request, or the teacher's **Mark present** action, and are written to the audit log.
- Server time, not the device clock, determines whether a session and code are valid.

## 9. Dashboards and reporting

**Date filter on session lists.** The teacher dashboard's **Recent sessions**, the teacher's **Sessions** page, the student dashboard's **Recent classes**, and the student's **History** page share one date filter: **All dates**, **Today**, **Yesterday**, **Last 7 days**, **This month**, or a **Custom** from–to range. Days are counted in the college's timezone and both ends are included. The choice is kept in the page address (`?from=&to=`), so it survives a refresh, carries over through **View all**, and sends paging back to page 1. It narrows the list only: attendance totals and percentages still cover every class.

**Subject filter for students.** On **Recent classes** and **History**, a student with classes in more than one subject also gets a **Subject** picker (**All subjects** or any subject they have had a class in). It combines with the date filter, is kept in the page address (`?subject=`), carries over through **View all**, and likewise narrows the list only.

### 9.1 Student dashboard

- The dashboard (`/student`) is semester-wise. A semester selector lists only the semesters the student has been enrolled in (current and previous, newest first, with the current semester flagged).
- Metric cards for the selected semester: Attendance %, Present, Classes held, and Awaiting review.
- A subject table (Subject, Type, Present, Total classes, Attendance) with one row per subject and type (Lecture or Lab) and an Overall row. Sessions recorded before subjects existed are grouped under "Subject not recorded". A note appears when classes are awaiting review. Rows with eligible absences in the current semester show **Regularize (n)** (§7.7).
- **How many can I miss?** In the current semester, each subject row and the Overall row say how many more classes the student can miss and stay at or above the college's attendance minimum ("You can miss 2 more and stay at 75% or above"), or how many in a row they must attend to get back to it ("Attend the next 4 classes to reach 75%"). Rates under the minimum are red, and a banner at the top lists every subject below it. The minimum is a college setting (default 75%) that administrators change in **Settings → Attendance rules**; awaiting-review classes count as absent, as in §8.2.
- **Download Excel** for the selected semester. The file contains the same table (with the Type column) plus the student's name, roll number, program, batch, class, semester, and awaiting-review count.
- Attendance trend over time (Planned beyond the current metric card).
- Session-level history with status and timestamp; each row is titled by subject with a Lecture/Lab chip, with class, program, and semester below.
- Regularization request status (pending, declined with the teacher's note, or regularized) on history rows.
- The history page keeps the record list and links back to the semester report for downloads. A **List / Calendar** switch shows a month grid with one dot per class (green present, amber in review, red absent); the subject filter applies, the arrows move between months, and tapping a day opens that day's classes in the list.
- When check-in cannot get a location, the student sees step-by-step help for their phone and browser (iPhone Safari or Chrome, Android Chrome, laptop) when permission is blocked, or tips for a weak reading, alongside **Try location again** and **Submit for teacher review**.

### 9.2 Teacher dashboard

- Active college programs, batches, semesters, and classes.
- Start-attendance action, with **Start again** chips for the teacher's recent class, subject, type and lab group combinations (mapped onto each class's current semester); one tap fills in every field.
- Active session and live roster. The roster can be searched by name or roll number and filtered (All, Needs review, Not present, Present). Each student who is not yet present has a one-tap **Mark present**, and **Approve N in review** approves every check-in in review except same-phone ones, which the teacher checks one by one. Quick marks show at once with a 6-second **Undo** and are saved after it (or straight away if the teacher leaves the page), with the reason "Confirmed by teacher in class."; after closing they count as teacher regularizations.
- On phones, a bar pinned above the bottom navigation keeps the countdown, **Project** and **Close** in reach during a live session.
- Tapping a student's name on the roster opens a quick look: their attendance in that class, subject and type this semester (against the college minimum) and their last five classes of it.
- The dashboard shows **Today**: each session the teacher opened today, with time, subject, class, type, present / total, and **Live** on the open one.
- **Project code** shows the QR code, six-digit code, countdown and "checked in" count full screen for a classroom projector.
- Session lists that show "Subject · Class" with a Lecture/Lab chip (for example "Lab · G1").
- Unverified submission queue.
- **Requests** (`/teacher/requests`, with a pending-count badge in navigation and a waiting-requests banner on the dashboard) with two tabs: **Student requests** (one card per student request, with the subject, type, and a checkbox per session) and **Mark present** (teacher regularization of their own sessions, §7.7).
- Per-session **Excel summary** download on the session page.
- Historical sessions and attendance summaries.
- **Reports** (`/teacher/reports`) with two tabs:
  - **My class register** — choose one class, subject, and type (and lab group, for labs) the teacher taught (from their own closed sessions), optionally a date range, preview each student's present, total, and percentage, and download. The Excel file is a date-by-date register (P present, A absent, R awaiting review and counted absent, – not on the roster for that session) followed by Present, Total classes, and Attendance % (**Excel register**); printed copies are made from Excel.
  - **Class semester report** — choose any class and semester in the college that has closed sessions, using four pickers in order: **Batch**, then **Program**, **Semester** and **Class**, each narrowed by the one before (a level with a single choice is picked automatically). It covers every subject of that class for the semester, including sessions taught by other teachers, so class teachers and mentors can see the whole picture. It has one column per subject and type ("Name (CODE) · Lecture" or "· Lab"). The Excel file shows each student's present/total per subject and type plus overall totals and percentage, with each subject's code, number of classes, and teacher(s) in the report details (**Excel report**); lab columns show the labs held per group (for example "held: G1 8 · G2 8 · G3 7"), and the report notes that each student's lab total counts only their group's labs. Every download is recorded in the audit log; the on-screen preview is not. When the sessions had no students on their rosters, the page says so and offers no download.
  - **Low attendance** — choose a class and semester with the same four pickers. It lists every student below the college minimum in any subject and type, or overall, lowest overall first, with each short subject's percentage, present/total, and how many classes in a row the student must attend to recover ("can't reach" when impossible). **Download Excel** gives one row per student and short subject; downloads are audited as `LOW_ATTENDANCE_EXPORTED`. Administrators open the same list from **Reports → Low attendance** (`/reports/low-attendance`).
- Excel (xlsx) downloads only; PDF and CSV are not offered for any download.

### 9.3 College administrator dashboard

- Institution and academic configuration.
- Teacher invitations (one at a time or from an Excel sheet), roles, and academic-catalog configuration.
- Attendance summaries by term, program, batch, domain, class, subject, teacher, and student.
- College members can be searched by name, roll or enrollment number, or email and filtered by role, 25 at a time; each student links to their attendance in Reports.
- **Not joined yet** groups every open student invitation by class (with expired links marked) and offers **Remind all** per class, which issues fresh links: emailed when email is configured, otherwise downloaded as Excel.
- **Settings → Attendance rules**: the college's attendance minimum (whole percent, 1–100, default 75), audited as `ATTENDANCE_MINIMUM_UPDATED`.
- Pending student approvals, Excel roster import (with roll and enrollment numbers and an optional lab group column), lab groups (**Academics → Lab groups**), and semester advancement.
- Unresolved exception counts; regularization request counts and an administrator request queue are Planned.
- Audit-log access (Planned).
- Filter-based reports (`/reports`) with institution-level Excel downloads; administrators may also download the class semester report.

### 9.4 Export rules

- Students export only their own records.
- Teachers export only sessions they conducted, except the audited class semester report, which covers all subjects of one class for one semester in their college.
- College administrators export only their institution's records.
- Precise coordinates are never included.
- Detailed files include attendance result, verification reason, derived distance when permitted, and timestamps in the college's timezone. Detailed files include a **Subject** column ("Name (CODE)") after **Class**, followed by **Type** (Lecture or Lab) and **Lab group**. Summary files are grouped per student per subject and type and give subject, type, classes held, present, absent, awaiting review (counted absent), and attendance percentage. Detailed files also include a **Regularized** column ("Yes" when a record was regularized).
- Downloads are Excel (xlsx) only; PDF downloads are not offered. Excel provides row-level data plus a "Report details" sheet (purpose-built reports list the report title first), and printing is done from Excel.
- Export files are generated only after authorization and downloaded directly; CollegeBox does not create public sharing links.

### 9.5 Feedback and installing

- Actions that change or remove things (revoking invitations, approving, rejecting, deactivating or reactivating members, advancing batches, auto-splitting lab groups, reminding students who haven't joined, reviewing college applications) ask for confirmation in an in-app dialog that says what will happen, with a red button for actions that remove or stop something.
- Short confirmations (saved, sent, approved, copied) appear as a toast at the bottom of the screen, above the phone navigation; results that list skipped items stay on the page. Changing a filter, picker or tab shows an "Updating…" overlay.
- CollegeBox can be added to a phone's home screen and opens full screen at sign-in. Signed-in users on a phone see a one-time suggestion: an **Install** button where the browser supports it (Android), or the **Share → Add to Home Screen** steps on iPhone Safari. It is not shown once installed or after it is dismissed.

## 10. In-app workflow updates and email

The MVP communicates workflow state inside the web application for:

- Teacher, administrator, and student invitations through a one-time link created by a college administrator or platform operator.
- Student enrolment approval and rejection (for submissions already pending).
- Regularization request submission and teacher decision (in-app only; email notifications are Planned).
- Institution or membership suspension.

**Attendance notifications (optional, students).** When a teacher starts a session, every student on its roster who has not checked in and has notifications on gets a web-push notification, for example "Operating Systems · Lecture: attendance is open · 5 minutes to check in. Tap to check in from the classroom." Tapping it opens check-in for that session, or the code screen with "Type the code shown in class" when the teacher requires the code. Each notification expires when the check-in window closes, so a phone that was offline never shows it late; delivery is best effort, and the Class is live card and the code remain the dependable routes.

- **Turning them on.** Students are offered notifications after a check-in (**Turn on** / **Not now**) and in **Settings → Notifications**, which shows this phone's state and what to do next. On Android (Chrome, Edge, Samsung Internet) they work in the browser. On iPhone they need iOS 16.4 or newer and CollegeBox added to the Home Screen; iPhone Safari users see the Share → Add to Home Screen steps instead of a Turn on button. Blocked notifications come with steps for Chrome, Samsung Internet, an installed Android app, or iPhone Settings. **Send a test** checks a phone really receives them.
- **Device details.** For each person and browser CollegeBox records the phone type (Android, iPhone, computer), browser, OS version, whether it was opened from the home screen, and the notification permission, never the full browser identification string; records unused for 180 days are deleted. Administrators see totals under **People → Student phones** (Android vs iPhone, how many get notifications, how many iPhone users still need to add CollegeBox to the Home Screen).
- Notifications are off until the deployment has web-push (VAPID) keys.

When email is configured, CollegeBox also sends transactional email through Resend for staff, administrator, and student invitations (including resends) and for approved and rejected updates on college applications already pending. If email is not configured or a message cannot be sent, every flow falls back to a copyable one-time link. CollegeBox does not send SMS, push notifications, or attendance-session alerts.

## 11. Privacy, security, and trust requirements

- Individual attendance data is private and role-based.
- College data is isolated from every other college.
- Location is requested only during an attendance action, never continuously in the background.
- Precise coordinates are encrypted and retained for no more than 30 days.
- After 30 days, CollegeBox retains only the derived distance, accuracy values, result, and audit history.
- Raw coordinates are excluded from dashboards and ordinary exports.
- The one-phone check stores only a SHA-256 hash of a random browser token, never the token itself; teachers see only "Same phone as <roll number>". The privacy page describes it under "Device check".
- Users receive clear notices before profile and location collection.
- Manual decisions and status changes are immutable audit events.
- CollegeBox provides account-data access and deletion-request workflows, subject to institutional attendance-retention requirements (Planned).
- An India privacy and legal review is a launch dependency, particularly for date-of-birth, precise-location, and under-18-user handling.

## 12. Experience and reliability requirements

- Responsive mobile-first experience for current Chrome and Safari releases.
- All screens follow the shared [CollegeBox design consistency guide](./DESIGN.md).
- The brand uses an original warm-paper, deep-ink, berry-accent visual system inspired by candid editorial design without copying reference-site assets.
- Landing and success surfaces may be playful; live attendance, privacy, reporting, and destructive actions remain visually restrained.
- Attendance states use the same approved label, icon, and color mapping across dashboards, rosters, reports, and exports.
- HTTPS is mandatory because browser location access requires a secure context.
- Target WCAG 2.1 AA accessibility.
- Provide 44 × 44 px minimum touch targets, visible keyboard focus, and text equivalents for charts and status colors.
- Clear states for location permission denied, location timeout, poor accuracy, invalid code, expired code, closed session, and lost connectivity.
- Signing out shows progress: the sign-out buttons are disabled with a spinner and "Signing out…", the app dims and shows a "Signing out…" banner until the sign-in page loads, and a failure shows "Couldn't sign out. Check your connection and try again." and re-enables the buttons.
- Support at least 300 near-simultaneous check-ins for one session.
- A check-in should complete within two seconds after a location reading is available.
- The teacher's live roster should reflect accepted submissions within five seconds.
- A typical semester export should become available within 30 seconds.
- Recoverable failures must not create duplicate sessions, check-ins, or corrections.

## 13. Acceptance criteria

The MVP is ready for launch when all of the following are demonstrated:

1. A student can mark attendance only after completing a valid registered-catalog profile for the exact class.
2. A teacher can start only active offerings in their college and cannot inspect another teacher's sessions, except through the audited class semester report.
3. A nearby submission with acceptable location accuracy becomes verified present.
4. An out-of-range, low-accuracy, or unavailable-location submission with a valid code becomes unverified.
5. An invalid or expired code creates no attendance result.
6. A session roster is fixed at session start, and non-submitters become absent at close.
7. Check-ins awaiting review count as absent in attendance percentages until approved, and are shown separately as awaiting review.
8. Network retries and repeated taps create only one student result.
9. Manual attendance and all later review changes create complete audit events, as do regularization requests and their decisions.
10. A teacher can change records only of their own sessions, and only while the session's semester is the batch's active semester; an administrator can change any record. A teacher can decide regularization requests for their own sessions.
11. Excel downloads enforce the same permissions as the dashboards, and every class semester report download is audited. If a download can't be produced, the page shows the reason instead of a failed browser download.
12. No report or export exposes raw coordinates.
13. A user from one college cannot discover or access another college's data.
14. Precise location evidence is automatically removed after 30 days.
15. Core teacher and student workflows pass mobile accessibility and performance testing.
16. Core screens match the approved design tokens and interaction patterns at 390, 768, and 1280 px widths.
17. Attendance status is never communicated by color alone.
18. Invitations and exports work without an email, SMS, or push-notification service; when email is not configured, invitations fall back to copyable links.

## 14. Assumptions and launch dependencies

- CollegeBox platform operators create institutions; approved college administrators manage their own academic structure and users.
- CollegeBox is invite only: students are invited from an administrator roster import and staff join only through invitations.
- Attendance is tracked by program, batch, class, subject, session type (Lecture or Lab), and academic term.
- The proximity threshold is fixed at 30 metres and the location-accuracy limit at 50 metres for the MVP, because indoor phone and laptop readings are commonly accurate to only 20–50 metres.
- The attendance window is configurable from one to 15 minutes and defaults to five minutes.
- The product is free; monetisation is not part of this release.
- Date of birth is required and gender is optional.
- The MVP does not gate accounts by age or implement guardian consent. Legal validation of this policy is required before enabling under-18 users.
- Location verification reduces casual remote check-ins but does not eliminate GPS spoofing.
