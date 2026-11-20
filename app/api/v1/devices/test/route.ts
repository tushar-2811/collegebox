import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getCurrentUser } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db/mongodb";
import { collections } from "@/lib/db/models";
import { sendNativeTestNotification, sendTestNotification } from "@/lib/push/send";
import { withApiGuard } from "@/lib/security/api-guard";
import { deviceHash, readDeviceToken } from "@/lib/security/device";

// Sends a test notification to the device making the request, so a student can check notifications really arrive.
async function sendTest(request: Request) {
  const user = await getCurrentUser();
  if (!user || !user.activeInstitutionId) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const device = readDeviceToken(request);
  const data = collections(await getDatabase());
  const saved = device.isNew ? null : await data.userDevices.findOne({ userId: new ObjectId(user.id), deviceHash: deviceHash(device.token) });
  if (!saved?.push && !saved?.nativePush) return NextResponse.json({ error: "Turn on notifications on this phone first." }, { status: 409 });
  // The mobile app has a push token; a browser has a web push subscription.
  const result = saved.nativePush ? await sendNativeTestNotification(saved.nativePush.token) : await sendTestNotification(saved.push!);
  if (result === "gone") await data.userDevices.updateOne({ _id: saved._id }, { $set: saved.nativePush ? { nativePush: null, updatedAt: new Date() } : { push: null, updatedAt: new Date() } });
  if (result !== "sent") return NextResponse.json({ error: result === "off" ? "Notifications are not set up yet." : result === "gone" ? "This phone stopped accepting notifications. Turn them on again." : "The test could not be sent. Try again in a minute." }, { status: result === "off" ? 503 : 502 });
  return NextResponse.json({ sent: true });
}

export const POST = withApiGuard(sendTest, { limit: 5 });
