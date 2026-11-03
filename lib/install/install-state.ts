"use client";

import { useSyncExternalStore } from "react";
import { track } from "@/lib/analytics/track";

// Whether CollegeBox can be (or already is) installed on this device, and how. Android browsers hand us an install
// event we keep for the Install button; iPhones need the Share → Add to Home Screen steps, which only Safari (and
// Chrome or Edge on iOS 16.4+) offer. Shared by the install banner and Settings.

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
export type InstallWay = "installed" | "prompt" | "ios-safari" | "ios-chrome" | "ios-other" | "manual";
export type InstallState = { way: InstallWay; ipad: boolean };

let installEvent: InstallEvent | null = null;
let installedNow = false;
const listeners = new Set<() => void>();
const notify = () => { cached = null; for (const listener of listeners) listener(); };

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (event) => { event.preventDefault(); installEvent = event as InstallEvent; notify(); });
  window.addEventListener("appinstalled", () => { installEvent = null; installedNow = true; notify(); track("install_accepted"); });
}

function read(): InstallState {
  const agent = navigator.userAgent;
  const ipad = /iPad/.test(agent) || (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1);
  const ios = ipad || /iPhone|iPod/.test(agent);
  const standalone = window.matchMedia("(display-mode: standalone)").matches || ("standalone" in navigator && Boolean((navigator as { standalone?: boolean }).standalone));
  if (standalone || installedNow) return { way: "installed", ipad };
  if (installEvent) return { way: "prompt", ipad };
  if (ios) return { way: /CriOS|EdgiOS/.test(agent) ? "ios-chrome" : /FxiOS|OPiOS|GSA\//.test(agent) ? "ios-other" : "ios-safari", ipad };
  return { way: "manual", ipad };
}

let cached: InstallState | null = null;
const snapshot = () => (cached ??= read());
const serverSnapshot = (): InstallState | null => null;

export function useInstallState() {
  return useSyncExternalStore((listener) => { listeners.add(listener); return () => listeners.delete(listener); }, snapshot, serverSnapshot);
}

// Shows the browser's own install dialog (Android/desktop Chrome). Resolves true when the person installs.
export async function promptInstall() {
  const event = installEvent;
  if (!event) return false;
  track("install_prompt_shown");
  await event.prompt();
  const { outcome } = await event.userChoice;
  if (outcome === "dismissed") track("install_dismissed");
  installEvent = null;
  if (outcome === "accepted") installedNow = true;
  notify();
  return outcome === "accepted";
}

// "Not now" hides a suggestion for a week rather than for ever.
const SNOOZE_MS = 7 * 24 * 60 * 60 * 1000;
export function snoozed(key: string) {
  try { return Date.now() - Number(window.localStorage.getItem(key) ?? 0) < SNOOZE_MS; } catch { return false; }
}
export function snooze(key: string) {
  try { window.localStorage.setItem(key, String(Date.now())); } catch { /* private mode: hidden for this visit only */ }
  notify();
}
