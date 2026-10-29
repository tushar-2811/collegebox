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
  event.waitUntil(
    (async () => {
      // Reuse an open CollegeBox window when there is one; otherwise open the app.
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of windows) {
        if (new URL(client.url).origin !== self.location.origin) continue;
        if ("navigate" in client) await client.navigate(url).catch(() => undefined);
        return client.focus();
      }
      return self.clients.openWindow(url);
    })(),
  );
});
