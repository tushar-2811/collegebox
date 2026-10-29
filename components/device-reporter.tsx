"use client";

import { useEffect } from "react";
import { currentDevice, registerWorker, reportDevice } from "@/lib/push/client";

const KEY = "collegebox-device-report";
const DAY_MS = 24 * 60 * 60 * 1000;

// Keeps the service worker and the server's record of this device current: the record once a day, or straight away
// when something that matters changes (installed to the home screen, notification permission, phone or OS version).
// Renders nothing.
export function DeviceReporter() {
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
    const signature = [device.platform, device.browser, device.osVersion, device.installed, device.permission].join("|");
    let last: { signature: string; at: number } | null = null;
    try { last = JSON.parse(window.localStorage.getItem(KEY) ?? "null"); } catch { /* private mode */ }
    if (last && last.signature === signature && Date.now() - last.at < DAY_MS) return;
    const timer = window.setTimeout(() => {
      void reportDevice().then(() => {
        try { window.localStorage.setItem(KEY, JSON.stringify({ signature, at: Date.now() })); } catch { /* private mode */ }
      }, () => undefined);
    }, 2000);
    return () => window.clearTimeout(timer);
  }, []);
  return null;
}
