import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db/mongodb";
import { collections } from "@/lib/db/models";
import { isPushServiceEndpoint, pushPublicKey } from "@/lib/push/config";
import { isExpoPushToken, nativePushEnabled } from "@/lib/push/expo";
import { withApiGuard } from "@/lib/security/api-guard";
import { deviceHash, readDeviceToken, rememberDevice } from "@/lib/security/device";

const pushSchema = z.object({
  endpoint: z.string().max(1024).refine(isPushServiceEndpoint, "Not a browser push service."),
  keys: z.object({ p256dh: z.string().min(1).max(200), auth: z.string().min(1).max(100) }),
});
const deviceSchema = z.object({
  platform: z.enum(["android", "ios", "desktop", "other"]),
  browser: z.enum(["chrome", "safari", "samsung", "edge", "firefox", "other"]),
  osVersion: z.string().regex(/^\d{1,3}(\.\d{1,3})?$/).nullable(),
  installed: z.boolean(),
  notificationPermission: z.enum(["granted", "denied", "default", "unsupported"]),
  // A subscription turns notifications on for this device; null turns them off; leaving it out keeps what is saved.
  push: pushSchema.nullable().optional(),
  // The same for the CollegeBox mobile app's Expo push token.
  nativePush: z.object({ provider: z.literal("expo"), token: z.string().max(256).refine(isExpoPushToken, "Not an app push token.") }).nullable().optional(),
});

// Records the signed-in person's current device (coarse facts only) and, when they allow it, its push subscription.
async function reportDevice(request: Request) {
  const user = await getCurrentUser();
  if (!user || !user.activeInstitutionId || !user.onboardingComplete) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const parsed = deviceSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid device details." }, { status: 400 });
  if (parsed.data.push && !pushPublicKey()) return NextResponse.json({ error: "Notifications are not set up yet." }, { status: 503 });
  if (parsed.data.nativePush && !nativePushEnabled()) return NextResponse.json({ error: "Notifications are not set up yet." }, { status: 503 });
  const device = readDeviceToken(request);
  const hash = deviceHash(device.token);
  const userId = new ObjectId(user.id);
  const institutionId = new ObjectId(user.activeInstitutionId);
  const data = collections(await getDatabase());
  const now = new Date();
  const { push, nativePush, ...facts } = parsed.data;
  // Only students get notifications, so only a student account holds a phone's subscription. A teacher or admin
  // signing in on a student's phone (common while testing, or a shared phone) must not take it from them.
  const subscription = user.role !== "student" ? null : push ? { endpoint: push.endpoint, p256dh: push.keys.p256dh, auth: push.keys.auth } : push;
  // A phone's subscription belongs to the account that turned notifications on last (shared phones).
  if (subscription) await data.userDevices.updateMany({ "push.endpoint": subscription.endpoint, $or: [{ userId: { $ne: userId } }, { deviceHash: { $ne: hash } }] }, { $set: { push: null, updatedAt: now } });
  const appToken = user.role !== "student" ? null : nativePush;
  if (appToken) await data.userDevices.updateMany({ "nativePush.token": appToken.token, $or: [{ userId: { $ne: userId } }, { deviceHash: { $ne: hash } }] }, { $set: { nativePush: null, updatedAt: now } });
  await data.userDevices.updateOne(
    { userId, deviceHash: hash },
    { $set: { institutionId, role: user.role, ...facts, ...(subscription !== undefined ? { push: subscription } : {}), ...(appToken !== undefined ? { nativePush: appToken } : {}), lastSeenAt: now, updatedAt: now }, $setOnInsert: { createdAt: now } },
    { upsert: true },
  );
  const saved = await data.userDevices.findOne({ userId, deviceHash: hash }, { projection: { push: 1, nativePush: 1 } });
  return rememberDevice(NextResponse.json({ notifications: Boolean(saved?.push || saved?.nativePush) }), device);
}

// Whether notifications are set up for CollegeBox and on for this device, with the public key needed to subscribe.
async function deviceStatus(request: Request) {
  const user = await getCurrentUser();
  if (!user || !user.activeInstitutionId) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const device = readDeviceToken(request);
  const saved = device.isNew ? null : await collections(await getDatabase()).userDevices.findOne({ userId: new ObjectId(user.id), deviceHash: deviceHash(device.token) }, { projection: { push: 1, nativePush: 1 } });
  return NextResponse.json({ publicKey: pushPublicKey(), nativePush: nativePushEnabled(), notifications: Boolean(saved?.push || saved?.nativePush) });
}

export const POST = withApiGuard(reportDevice, { limit: 30 });
export const GET = withApiGuard(deviceStatus, { limit: 60 });
