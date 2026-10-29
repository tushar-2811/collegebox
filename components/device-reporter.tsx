"use client";

import { useEffect } from "react";
import { currentDevice, reportDevice } from "@/lib/push/client";

const KEY = "collegebox-device-report";
const DAY_MS = 24 * 60 * 60 * 1000;

// Keeps the server's record of this device current: once a day, or straight away when something that matters
// changes (installed to the home screen, notification permission, phone or OS version). Renders nothing.
export function DeviceReporter() {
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
