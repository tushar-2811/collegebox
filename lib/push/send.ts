import "server-only";

import webpush from "web-push";
import type { Db, ObjectId } from "mongodb";
import { collections } from "@/lib/db/models";
import { pushPublicKey } from "@/lib/push/config";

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
      url: session.requireCode ? "/student/check-in" : `/student/check-in?session=${session.id}`,
      tag: `session-${session.id}`,
    };
  }
  return {
    title: `${session.subjectName ?? session.className} · ${type}: attendance is open`,
    body: session.requireCode
      ? `${session.minutes} minutes to check in. Type the code shown in class.`
      : `${session.minutes} minutes to check in. Tap to check in from the classroom.`,
    url: session.requireCode ? "/student/check-in" : `/student/check-in?session=${session.id}`,
    tag: `session-${session.id}`,
  };
}

const CONCURRENCY = 10;

// Sends the "attendance is open" notification to every student on the session's roster who hasn't checked in and has
// notifications on (used again for the teacher's "Remind" button). Each one expires when the check-in window closes, so a phone that was offline never shows it
// late. Subscriptions the push service says are gone (404/410) are removed. Returns counts for the audit log.
export async function notifySessionOpened(database: Db, institutionId: ObjectId, sessionId: ObjectId, actorId: ObjectId, { reminder = false }: { reminder?: boolean } = {}) {
  const publicKey = pushPublicKey();
  if (!publicKey) return { devices: 0, sent: 0, removed: 0 };
  webpush.setVapidDetails(process.env.VAPID_SUBJECT?.trim() || process.env.APP_BASE_URL?.trim() || "https://collegebox.vercel.app", publicKey, process.env.VAPID_PRIVATE_KEY!.trim());
  const data = collections(database);
  const session = await data.attendanceSessions.findOne({ _id: sessionId, institutionId, state: "OPEN" });
  if (!session) return { devices: 0, sent: 0, removed: 0 };
  const secondsLeft = Math.floor((session.closesAt.getTime() - Date.now()) / 1000);
  if (secondsLeft < 30) return { devices: 0, sent: 0, removed: 0 };
  const students = await data.attendanceRecords.distinct("studentId", { institutionId, sessionId, status: "NOT_MARKED" });
  const devices = students.length ? await data.userDevices.find({ institutionId, userId: { $in: students }, role: "student", "push.endpoint": { $type: "string" } }, { projection: { push: 1 } }).toArray() : [];
  const notice = sessionOpenedNotice({ id: sessionId.toString(), subjectName: session.subjectName, className: session.className, sessionType: session.sessionType, labGroupName: session.labGroupName, requireCode: session.requireCode, manual: session.locationMode === "MANUAL", minutes: Math.max(1, Math.round(secondsLeft / 60)) }, reminder);
  const payload = JSON.stringify(notice);
  let sent = 0;
  const gone: ObjectId[] = [];
  for (let start = 0; start < devices.length; start += CONCURRENCY) {
    await Promise.all(devices.slice(start, start + CONCURRENCY).map(async (device) => {
      const push = device.push!;
      try {
        await webpush.sendNotification({ endpoint: push.endpoint, keys: { p256dh: push.p256dh, auth: push.auth } }, payload, { TTL: secondsLeft, urgency: "high", topic: sessionId.toString(), timeout: 10_000 });
        sent += 1;
      } catch (error) {
        const status = (error as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) gone.push(device._id);
      }
    }));
  }
  const now = new Date();
  if (gone.length) await data.userDevices.updateMany({ _id: { $in: gone } }, { $set: { push: null, updatedAt: now } });
  const result = { devices: devices.length, sent, removed: gone.length };
  await data.auditEvents.insertOne({ institutionId, actorId, action: reminder ? "SESSION_REMINDER_SENT" : "SESSION_NOTIFICATIONS_SENT", resourceType: "attendanceSession", resourceId: sessionId, after: result, createdAt: now });
  return result;
}

// A one-off "notifications are working" message to one device, from Settings → Send a test.
export async function sendTestNotification(push: { endpoint: string; p256dh: string; auth: string }) {
  const publicKey = pushPublicKey();
  if (!publicKey) return "off" as const;
  webpush.setVapidDetails(process.env.VAPID_SUBJECT?.trim() || process.env.APP_BASE_URL?.trim() || "https://collegebox.vercel.app", publicKey, process.env.VAPID_PRIVATE_KEY!.trim());
  try {
    await webpush.sendNotification({ endpoint: push.endpoint, keys: { p256dh: push.p256dh, auth: push.auth } }, JSON.stringify({ title: "CollegeBox notifications are on", body: "You'll get one like this when a teacher opens attendance for your class.", url: "/student", tag: "collegebox-test" }), { TTL: 120, urgency: "high", timeout: 10_000 });
    return "sent" as const;
  } catch (error) {
    const status = (error as { statusCode?: number }).statusCode;
    return status === 404 || status === 410 ? "gone" as const : "failed" as const;
  }
}
