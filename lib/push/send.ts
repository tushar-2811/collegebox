import "server-only";

import webpush from "web-push";
import { ObjectId, type Db } from "mongodb";
import { today } from "@/lib/domain/date-range";
import { institutionDayBoundary } from "@/lib/domain/reports";
import { collections } from "@/lib/db/models";
import { pushPublicKey } from "@/lib/push/config";
import { nativePushEnabled, sendNativePush } from "@/lib/push/expo";

export type SessionNotice = { title: string; body: string; url: string; tag: string };

// What students see when attendance opens (or, with reminder, when the teacher reminds those who haven't checked in). With the code required it sends them to type it; otherwise the
// notification opens check-in for that session directly. Either way it asks them to check in from the classroom.
export function sessionOpenedNotice(session: { id: string; subjectName?: string | null; className: string; sessionType?: "LECTURE" | "LAB" | null; labGroupName?: string | null; requireCode?: boolean; manual?: boolean; minutes: number }, reminder = false): SessionNotice {
  const type = session.sessionType === "LAB" ? (session.labGroupName ? `Lab · ${session.labGroupName}` : "Lab") : "Lecture";
  // Manual attendance: the teacher marks everyone, so the notice only says it has started and asks nothing of students.
  if (session.manual) {
    return { title: `${session.subjectName ?? session.className} · ${type}: attendance started`, body: "Your teacher is marking attendance in class. You don't need to check in.", url: "/student", tag: `session-${session.id}` };
  }
  const how = session.requireCode ? "Type the code shown in class." : "Tap to check in from the classroom.";
  if (reminder) {
    return {
      title: `${session.subjectName ?? session.className} · ${type}: ${session.minutes} ${session.minutes === 1 ? "minute" : "minutes"} left`,
      body: `You haven't checked in yet. ${how}`,
      url: `/student/check-in?session=${session.id}`,
      tag: `session-${session.id}`,
    };
  }
  return {
    title: `${session.subjectName ?? session.className} · ${type}: attendance is open`,
    body: session.requireCode
      ? `${session.minutes} minutes to check in. Type the code shown in class.`
      : `${session.minutes} minutes to check in. Tap to check in from the classroom.`,
    url: `/student/check-in?session=${session.id}`,
    tag: `session-${session.id}`,
  };
}

const CONCURRENCY = 10;
// Apart from "attendance is open", a student gets at most this many notifications a day (reminders and decisions), so
// they never feel spammed into turning notifications off and missing the one that matters.
export const DAILY_STUDENT_NOTICE_CAP = 2;
const NOTIFIED = "STUDENT_NOTIFIED";

type PushDevice = { _id: ObjectId; userId: ObjectId; push?: { endpoint: string; p256dh: string; auth: string } | null; nativePush?: { provider: "expo"; token: string } | null };

// Whether any notification channel is set up: web push (VAPID keys) for the website, Expo push for the mobile app.
export const pushAvailable = () => Boolean(pushPublicKey()) || nativePushEnabled();

function configureVapid() {
  const publicKey = pushPublicKey();
  if (!publicKey) return false;
  webpush.setVapidDetails(process.env.VAPID_SUBJECT?.trim() || process.env.APP_BASE_URL?.trim() || "https://collegebox.vercel.app", publicKey, process.env.VAPID_PRIVATE_KEY!.trim());
  return true;
}

// Sends one payload per device: web push for browsers (a few at a time), Expo push for the mobile app (in batches).
// Subscriptions and app tokens the push service says are gone are removed. Returns how many arrived and which users
// got at least one.
async function deliver(data: ReturnType<typeof collections>, devices: PushDevice[], payloadFor: (device: PushDevice) => string, options: webpush.RequestOptions) {
  let sent = 0;
  const reached = new Set<string>();
  const gone: ObjectId[] = [];
  const goneNative: ObjectId[] = [];
  const web = configureVapid() ? devices.filter((device) => device.push) : [];
  for (let start = 0; start < web.length; start += CONCURRENCY) {
    await Promise.all(web.slice(start, start + CONCURRENCY).map(async (device) => {
      const push = device.push!;
      try {
        await webpush.sendNotification({ endpoint: push.endpoint, keys: { p256dh: push.p256dh, auth: push.auth } }, payloadFor(device), { timeout: 10_000, ...options });
        sent += 1;
        reached.add(device.userId.toString());
      } catch (error) {
        const status = (error as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) gone.push(device._id);
      }
    }));
  }
  const native = devices.filter((device) => device.nativePush?.token);
  const results = await sendNativePush(native.map((device) => {
    const notice = JSON.parse(payloadFor(device)) as SessionNotice;
    return { to: device.nativePush!.token, title: notice.title, body: notice.body, url: notice.url, tag: notice.tag, ttlSeconds: options.TTL ?? 24 * 60 * 60, urgent: options.urgency === "high" };
  }));
  results.forEach((result, index) => {
    if (result === "sent") {
      sent += 1;
      reached.add(native[index].userId.toString());
    } else if (result === "gone") goneNative.push(native[index]._id);
  });
  if (gone.length) await data.userDevices.updateMany({ _id: { $in: gone } }, { $set: { push: null, updatedAt: new Date() } });
  if (goneNative.length) await data.userDevices.updateMany({ _id: { $in: goneNative } }, { $set: { nativePush: null, updatedAt: new Date() } });
  return { sent, reached, removed: gone.length + goneNative.length };
}

function studentDevices(data: ReturnType<typeof collections>, institutionId: ObjectId, students: ObjectId[]) {
  return students.length ? data.userDevices.find({ institutionId, userId: { $in: students }, role: "student", $or: [{ "push.endpoint": { $type: "string" } }, { "nativePush.token": { $type: "string" } }] }, { projection: { userId: 1, push: 1, nativePush: 1 } }).toArray() : Promise.resolve([] as PushDevice[]);
}

// Students (of those given) who can still get a capped notification today, in the college's own day.
async function underDailyCap(data: ReturnType<typeof collections>, institutionId: ObjectId, students: ObjectId[], now: Date) {
  if (!students.length) return [];
  const institution = await data.institutions.findOne({ _id: institutionId }, { projection: { timezone: 1 } });
  const timezone = institution?.timezone ?? "Asia/Kolkata";
  const since = institutionDayBoundary(today(timezone, now), timezone);
  const counts = await data.auditEvents.aggregate<{ _id: ObjectId; n: number }>([
    { $match: { institutionId, resourceType: "user", resourceId: { $in: students }, action: NOTIFIED, createdAt: { $gte: since } } },
    { $group: { _id: "$resourceId", n: { $sum: 1 } } },
  ]).toArray();
  const used = new Map(counts.map((entry) => [entry._id.toString(), entry.n]));
  return students.filter((student) => (used.get(student.toString()) ?? 0) < DAILY_STUDENT_NOTICE_CAP);
}

async function recordNotified(data: ReturnType<typeof collections>, institutionId: ObjectId, actorId: ObjectId, students: string[], kind: string, now: Date) {
  if (!students.length) return;
  await data.auditEvents.insertMany(students.map((student) => ({ institutionId, actorId, action: NOTIFIED, resourceType: "user", resourceId: new ObjectId(student), after: { kind }, createdAt: now })));
}

// Sends the "attendance is open" notification to every student on the session's roster who hasn't checked in and has
// notifications on, and again for the teacher's "Remind" button (reminders count towards the daily cap). Each one
// expires when the check-in window closes, so a phone that was offline never shows it late. Returns counts for the
// audit log.
export async function notifySessionOpened(database: Db, institutionId: ObjectId, sessionId: ObjectId, actorId: ObjectId, { reminder = false }: { reminder?: boolean } = {}) {
  if (!pushAvailable()) return { devices: 0, sent: 0, removed: 0 };
  const data = collections(database);
  const session = await data.attendanceSessions.findOne({ _id: sessionId, institutionId, state: "OPEN" });
  if (!session) return { devices: 0, sent: 0, removed: 0 };
  const secondsLeft = Math.floor((session.closesAt.getTime() - Date.now()) / 1000);
  if (secondsLeft < 30) return { devices: 0, sent: 0, removed: 0 };
  const now = new Date();
  const waiting = await data.attendanceRecords.distinct("studentId", { institutionId, sessionId, status: "NOT_MARKED" });
  const students = reminder ? await underDailyCap(data, institutionId, waiting, now) : waiting;
  const devices = await studentDevices(data, institutionId, students);
  const payload = JSON.stringify(sessionOpenedNotice({ id: sessionId.toString(), subjectName: session.subjectName, className: session.className, sessionType: session.sessionType, labGroupName: session.labGroupName, requireCode: session.requireCode, manual: session.locationMode === "MANUAL", minutes: Math.max(1, Math.round(secondsLeft / 60)) }, reminder));
  const delivery = await deliver(data, devices, () => payload, { TTL: secondsLeft, urgency: "high", topic: sessionId.toString() });
  if (reminder) await recordNotified(data, institutionId, actorId, [...delivery.reached], "reminder", now);
  const result = { devices: devices.length, sent: delivery.sent, removed: delivery.removed };
  await data.auditEvents.insertOne({ institutionId, actorId, action: reminder ? "SESSION_REMINDER_SENT" : "SESSION_NOTIFICATIONS_SENT", resourceType: "attendanceSession", resourceId: sessionId, after: result, createdAt: now });
  return result;
}

export type StudentNotice = SessionNotice & { studentId: ObjectId };

// A teacher's decision about a student (a request approved or declined, a check-in confirmed), one notification per
// student however many classes it covers. Kept for a day if the phone is offline; skipped once the student has had
// today's share of notifications (they still see it in the app).
export async function sendStudentNotices(database: Db, institutionId: ObjectId, actorId: ObjectId, notices: StudentNotice[], kind: string) {
  if (!notices.length || !pushAvailable()) return { students: 0, sent: 0, capped: 0 };
  const data = collections(database);
  const now = new Date();
  const byStudent = new Map(notices.map(({ studentId, ...notice }) => [studentId.toString(), { studentId, payload: JSON.stringify(notice) }]));
  const wanting = [...byStudent.values()].map((notice) => notice.studentId);
  const allowed = await underDailyCap(data, institutionId, wanting, now);
  const devices = await studentDevices(data, institutionId, allowed);
  const delivery = await deliver(data, devices, (device) => byStudent.get(device.userId.toString())!.payload, { TTL: 24 * 60 * 60, urgency: "normal" });
  await recordNotified(data, institutionId, actorId, [...delivery.reached], kind, now);
  return { students: delivery.reached.size, sent: delivery.sent, capped: wanting.length - allowed.length };
}

const TEST_NOTICE = { title: "CollegeBox notifications are on", body: "You'll get one like this when a teacher opens attendance for your class.", url: "/student", tag: "collegebox-test" };

// The same test, to the mobile app.
export async function sendNativeTestNotification(token: string) {
  if (!nativePushEnabled()) return "off" as const;
  const [result] = await sendNativePush([{ to: token, ...TEST_NOTICE, ttlSeconds: 120, urgent: true }]);
  return result;
}

// A one-off "notifications are working" message to one device, from Settings → Send a test.
export async function sendTestNotification(push: { endpoint: string; p256dh: string; auth: string }) {
  if (!configureVapid()) return "off" as const;
  try {
    await webpush.sendNotification({ endpoint: push.endpoint, keys: { p256dh: push.p256dh, auth: push.auth } }, JSON.stringify(TEST_NOTICE), { TTL: 120, urgency: "high", timeout: 10_000 });
    return "sent" as const;
  } catch (error) {
    const status = (error as { statusCode?: number }).statusCode;
    return status === 404 || status === 410 ? "gone" as const : "failed" as const;
  }
}
