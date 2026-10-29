// CollegeBox service worker. It only shows attendance notifications and opens the right screen when one is tapped;
// it does not cache pages, so the app always loads fresh from the server.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : "" };
  }
  event.waitUntil(
    self.registration.showNotification(data.title || "CollegeBox", {
      body: data.body || "",
      icon: "/icon/192",
      badge: "/push-badge",
      // One notification per session: a repeat replaces it instead of stacking.
      tag: data.tag || "collegebox",
      renotify: true,
      data: { url: data.url || "/student" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL((event.notification.data && event.notification.data.url) || "/student", self.location.origin).href;
  event.waitUntil(openFromNotification(url));
});

// Brings CollegeBox to the front on the notification's screen. Order matters on Android: a window may only be focused
// for a short time after the tap, so focus first (before any page load), then move it to the right screen. If there is
// no CollegeBox window, or it can't be focused, open a new one, which opens the installed app when there is one.
async function openFromNotification(url) {
  const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  const existing = windows.find((client) => new URL(client.url).origin === self.location.origin);
  if (existing) {
    try {
      const focused = await existing.focus();
      if (focused && focused.url !== url) {
        // navigate() only works for pages this worker controls; otherwise ask the page to go there itself.
        if (focused.navigate) await focused.navigate(url).catch(() => focused.postMessage({ type: "collegebox:open", url }));
        else focused.postMessage({ type: "collegebox:open", url });
      }
      return;
    } catch {
      // Not allowed to focus: fall through and open a window instead.
    }
  }
  if (self.clients.openWindow) await self.clients.openWindow(url);
}
