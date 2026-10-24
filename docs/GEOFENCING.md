# Geofencing options (not built yet)

> Status (24 October 2026): nothing in this document is built yet except the items listed under "What CollegeBox already does". It explains, for colleges and pilot teams, the options for checking more reliably that a student is really in the classroom, and the order in which we recommend trying them. Related documents: [PRD](PRD.md) · [TRD](TRD.md).

| Field | Value |
| --- | --- |
| Document status | Options for discussion |
| Audience | College administrators, teachers, pilot coordinators |
| Last updated | 24 October 2026 |

## 1. What CollegeBox already does

- **Distance to the teacher.** When a session starts, CollegeBox records the teacher's location. A student's check-in is **Present — Verified** when the student is within 30 metres of the teacher and both readings are accurate to 50 metres or better. Anything else goes to the teacher as **Present — Unverified** for review.
- **Best reading in eight seconds.** Phones and laptops often give a rough first reading indoors. CollegeBox listens for up to eight seconds and keeps the most accurate reading, stopping early once a reading is accurate to 15 metres.
- **One phone per check-in.** The first check-in from a browser stores a random token in that browser. If a second student checks in to the same session from the same phone, that check-in goes to teacher review and the roster shows "Same phone as <roll number>". This catches one student checking in friends from their own phone; it does not stop someone who uses a private window, clears cookies, or switches browser.
- **A short session code.** The six-digit code (or QR code) works only while the session is open, one to 15 minutes.

The main weakness today is that verification depends on the **teacher's** reading. If the teacher's laptop reports, for example, ±35 metres indoors, every student is compared against an uncertain point, and a teacher without location access can only start a manual session where every check-in goes to review.

## 2. Options

### 2.1 Saved room locations (recommended first)

An administrator records the GPS centre of each classroom and lab **once**, standing in the room.

- **Recording.** The administrator's phone collects readings for 30–60 seconds. Weak readings (poor accuracy) are discarded and the rest are averaged into one centre point. Each room gets a name with building and floor labels, and its own radius (default 25 metres).
- **Using it.** When starting a session, the teacher picks the room instead of capturing their own location. Students are then checked against the saved room centre.
- **The rule.** A student is verified when `distance to room centre − student's reported accuracy ≤ room radius`. Subtracting the student's accuracy gives the benefit of the doubt to a student whose reading is uncertain but could be inside the room.
- **What it fixes.** It removes the error of the teacher's device (such as the 35-metre laptop reading above), and teachers can start sessions without location access at all.
- **Limits.** Indoor phone GPS is typically accurate to only 5–30 metres. Rooms whose centres are closer than about 30 metres cannot reliably be told apart, and GPS cannot tell floors apart, so a student in the room directly above or below may be verified. Saved rooms make the check fairer and more consistent; they do not make it exact.

### 2.2 Rotating code

Instead of one code for the whole session, the code on the teacher's screen changes about every 20 seconds.

- The code is calculated from a secret held by the server for that session and the current 20-second time slot (an HMAC). The server accepts the current code and the previous one, so a student who typed it just as it changed is not rejected.
- **What it fixes.** A photo of the board or a code forwarded on a messaging group stops working within seconds, so a student outside the room must be in live contact with someone inside.
- **Limits.** Live relaying of the code is still possible. Teachers need to keep the code visible on a projector or screen.

### 2.3 College Wi-Fi or public IP check

The server can note whether a check-in comes from the college's known Wi-Fi network or public IP addresses.

- This is useful only as an **extra on-campus signal**, for example to raise or lower review priority. It must not decide attendance on its own: students on mobile data are off the college network even in class, one IP address covers the whole campus rather than a room, and IP addresses can change or be shared.

### 2.4 Bluetooth beacons

Small Bluetooth beacons in each room can confirm that a phone is physically nearby.

- They need beacon hardware in every room (purchase, batteries, maintenance) and a native mobile app. Web browsers on iPhone do not support Bluetooth scanning, so this cannot work in CollegeBox's current browser-based design. It is not planned for the MVP.

### 2.5 Biometrics

Face or fingerprint checks are **out of scope**. They raise significant privacy and consent questions (especially for students under 18), need special hardware or native apps, and are excluded from the MVP.

## 3. Comparison

| Option | Stops | Cost to the college | Fits the current web app |
| --- | --- | --- | --- |
| Saved room locations | Teacher-device error; teachers without location | One visit per room to record it | Yes |
| Rotating code | Forwarded photos and codes | A visible screen in class | Yes |
| Wi-Fi / IP check | Nothing on its own; extra signal only | Listing the college's networks | Yes |
| Bluetooth beacons | Students not physically near the room | Hardware in every room | No (needs a native app) |
| Biometrics | Proxy attendance | Hardware, consent, legal review | No (out of scope) |

## 4. Recommended rollout

1. **Saved rooms.** Record the classrooms and labs used in the pilot, and let teachers pick the room when starting a session.
2. **Rotating code.** Add the changing code so forwarded codes expire.
3. **Measure in the pilot.** For each room, track how many check-ins go to teacher review. A high review rate in one room usually means the saved centre or radius is wrong for that room, or the room is near another one.
4. **Tune the radius.** Adjust each room's radius (or re-record its centre) based on that review rate, rather than changing the rule for the whole college.

None of these options can guarantee that a student is in the room: operating-system location spoofing and determined cheating remain possible. The aim is to make casual proxy attendance hard while keeping honest students out of the review queue.
