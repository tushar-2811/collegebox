"use client";

import { describeDevice, pushSupport, type DeviceSummary, type PushSupport } from "@/lib/domain/device-info";
import type { NotificationPermissionState } from "@/lib/db/models";

// Browser-side helpers for device reporting and notifications. Nothing here runs on the server.

export type DeviceState = DeviceSummary & { installed: boolean; permission: NotificationPermissionState; support: PushSupport };

export function currentDevice(): DeviceState {
  const summary = describeDevice(navigator.userAgent, navigator.maxTouchPoints);
  const installed = window.matchMedia("(display-mode: standalone)").matches || ("standalone" in navigator && Boolean((navigator as { standalone?: boolean }).standalone));
  const hasPushApi = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  const permission: NotificationPermissionState = "Notification" in window ? Notification.permission : "unsupported";
  return { ...summary, installed, permission, support: pushSupport(summary, { installed, hasPushApi }) };
}

export async function registerWorker() {
  if (!("serviceWorker" in navigator)) return null;
  try {
    // Always fetch the worker script fresh, so a fixed worker reaches phones on their next visit.
    return await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
  } catch {
    return null;
  }
}

async function post(device: DeviceState, push?: PushSubscriptionJSON | null) {
  const response = await fetch("/api/v1/devices", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ platform: device.platform, browser: device.browser, osVersion: device.osVersion, installed: device.installed, notificationPermission: device.permission, ...(push !== undefined ? { push: push && { endpoint: push.endpoint, keys: push.keys } } : {}) }),
  });
  const body = (await response.json().catch(() => null)) as { error?: string; notifications?: boolean } | null;
  if (!response.ok) throw new Error(body?.error ?? "Could not save this device.");
  return Boolean(body?.notifications);
}

// Reports this device, keeping the server's copy of the push subscription in step with the browser's.
export async function reportDevice() {
  const device = currentDevice();
  const registration = await registerWorker();
  const subscription = await registration?.pushManager?.getSubscription().catch(() => null);
  return post(device, subscription ? subscription.toJSON() : device.permission === "denied" ? null : undefined);
}

function keyBytes(base64: string) {
  const padded = (base64 + "=".repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(padded), (character) => character.charCodeAt(0));
}

// Must be called from a tap: browsers only show the permission prompt in response to the user.
export async function enableNotifications(publicKey: string): Promise<"on" | "denied" | "failed"> {
  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    await post(currentDevice(), null).catch(() => undefined);
    return permission === "denied" ? "denied" : "failed";
  }
  const registration = await registerWorker();
  if (!registration) return "failed";
  await navigator.serviceWorker.ready;
  try {
    const existing = await registration.pushManager.getSubscription();
    const subscription = existing ?? await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) });
    return (await post(currentDevice(), subscription.toJSON())) ? "on" : "failed";
  } catch {
    return "failed";
  }
}

// Re-creates this phone's subscription when notifications are already allowed but the server has none for this
// account: after another account used the phone, the app was reinstalled, or the push service dropped the old one.
// No prompt appears, because permission was already given. Returns whether notifications are now on.
export async function restoreNotifications(publicKey: string) {
  if (!("Notification" in window) || Notification.permission !== "granted") return false;
  const registration = await registerWorker();
  if (!registration?.pushManager) return false;
  await navigator.serviceWorker.ready;
  try {
    const subscription = (await registration.pushManager.getSubscription()) ?? await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) });
    return await post(currentDevice(), subscription.toJSON());
  } catch {
    return false;
  }
}

export async function disableNotifications() {
  const registration = await registerWorker();
  const subscription = await registration?.pushManager.getSubscription().catch(() => null);
  await subscription?.unsubscribe().catch(() => undefined);
  await post(currentDevice(), null);
}
