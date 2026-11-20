import "server-only";

// Notifications to the CollegeBox mobile app, sent through Expo's push service (which delivers to FCM on Android and
// APNs on iPhone using the credentials stored in the app's Expo project). The website's own notifications still go
// through web push; see lib/push/send.ts.

const ENDPOINT = "https://exp.host/--/api/v2/push/send";
const BATCH = 100;
const TOKEN = /^Expo(nent)?PushToken\[[A-Za-z0-9_-]{10,200}\]$/;

export const isExpoPushToken = (value: string) => TOKEN.test(value);

// On unless switched off; EXPO_ACCESS_TOKEN is only needed when the Expo project requires authenticated sends.
export const nativePushEnabled = () => process.env.EXPO_PUSH_DISABLED?.trim() !== "true";

export type NativeMessage = { to: string; title: string; body: string; url: string; tag: string; ttlSeconds: number; urgent: boolean };

type Ticket = { status: "ok" | "error"; details?: { error?: string } };

// Sends each message once. Returns, per message in order, "sent", "gone" (the app was uninstalled or the token is
// no longer valid, so it should be forgotten) or "failed".
export async function sendNativePush(messages: NativeMessage[]): Promise<("sent" | "gone" | "failed")[]> {
  if (!messages.length || !nativePushEnabled()) return messages.map(() => "failed");
  const results: ("sent" | "gone" | "failed")[] = [];
  const accessToken = process.env.EXPO_ACCESS_TOKEN?.trim();
  for (let start = 0; start < messages.length; start += BATCH) {
    const batch = messages.slice(start, start + BATCH);
    try {
      const response = await fetch(ENDPOINT, {
        method: "POST",
        headers: { accept: "application/json", "content-type": "application/json", ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}) },
        body: JSON.stringify(batch.map((message) => ({
          to: message.to,
          title: message.title,
          body: message.body,
          data: { url: message.url, tag: message.tag },
          ttl: message.ttlSeconds,
          priority: message.urgent ? "high" : "normal",
          sound: "default",
          channelId: "attendance",
          // Replaces an earlier notification with the same tag on iPhone, like the website's notification tags.
          collapseId: message.tag,
        }))),
        signal: AbortSignal.timeout(10_000),
      });
      const body = (await response.json().catch(() => null)) as { data?: Ticket[] } | null;
      const tickets = response.ok && Array.isArray(body?.data) ? body.data : [];
      batch.forEach((_, index) => {
        const ticket = tickets[index];
        results.push(ticket?.status === "ok" ? "sent" : ticket?.details?.error === "DeviceNotRegistered" ? "gone" : "failed");
      });
    } catch {
      batch.forEach(() => results.push("failed"));
    }
  }
  return results;
}
