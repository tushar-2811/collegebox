"use client";

import { useEffect } from "react";
import { currentDevice, registerWorker, reportDevice, restoreNotifications } from "@/lib/push/client";
import type { UserRole } from "@/lib/domain/types";

const KEY = "collegebox-device-report";
const DAY_MS = 24 * 60 * 60 * 1000;
const HEALTH_KEY = "collegebox-push-checked";

// Keeps the service worker and the server's record of this device current: the record once a day, or straight away
// when something that matters changes (account role, installed to the home screen, notification permission, phone or
// OS version), and a student's lost subscription restored.
// Renders nothing.
export function DeviceReporter({ role }: { role: UserRole }) {
  // Keep the service worker current, and follow its request to open a notification's screen when it can't move this
  // page itself (a page it doesn't control yet).
  useEffect(() => {
    void registerWorker().then((registration) => registration?.update().catch(() => undefined));
    if (!("serviceWorker" in navigator)) return;
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; url?: string } | null;
      if (data?.type !== "collegebox:open" || !data.url) return;
      const target = new URL(data.url, window.location.origin);
      if (target.origin === window.location.origin) window.location.assign(target.href);
    };
    navigator.serviceWorker.addEventListener("message", onMessage);
    return () => navigator.serviceWorker.removeEventListener("message", onMessage);
  }, []);

  useEffect(() => {
    const device = currentDevice();
    // The role is part of the signature, so switching accounts on a phone reports straight away.
    const signature = [role, device.platform, device.browser, device.osVersion, device.installed, device.permission].join("|");
    let last: { signature: string; at: number } | null = null;
    try { last = JSON.parse(window.localStorage.getItem(KEY) ?? "null"); } catch { /* private mode */ }
    const due = !last || last.signature !== signature || Date.now() - last.at >= DAY_MS;
    const remember = () => { try { window.localStorage.setItem(KEY, JSON.stringify({ signature, at: Date.now() })); } catch { /* private mode */ } };
    // A student who allowed notifications is checked once per visit: if the server has no subscription for them on
    // this phone, it's quietly restored.
    let checkHealth = false;
    if (role === "student" && device.permission === "granted") {
      try { checkHealth = window.sessionStorage.getItem(HEALTH_KEY) !== "1"; } catch { checkHealth = true; }
    }
    if (!due && !checkHealth) return;
    const timer = window.setTimeout(() => {
      void (async () => {
        if (checkHealth) {
          try { window.sessionStorage.setItem(HEALTH_KEY, "1"); } catch { /* private mode */ }
          const status = (await fetch("/api/v1/devices", { cache: "no-store" }).then((response) => response.json(), () => null)) as { publicKey?: string | null; notifications?: boolean } | null;
          if (status?.publicKey && !status.notifications && await restoreNotifications(status.publicKey).catch(() => false)) { remember(); return; }
        }
        if (due) await reportDevice().then(remember, () => undefined);
      })();
    }, 2000);
    return () => window.clearTimeout(timer);
  }, [role]);
  return null;
}
