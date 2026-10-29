import type { DeviceBrowser, DevicePlatform } from "@/lib/db/models";

// Turns the browser's identification string into the few coarse facts CollegeBox keeps: phone type, browser and OS
// version. Runs in the browser; only this summary is sent to the server.
export type DeviceSummary = { platform: DevicePlatform; browser: DeviceBrowser; osVersion: string | null };

export function describeDevice(userAgent: string, maxTouchPoints = 0): DeviceSummary {
  // iPadOS reports itself as a Mac; touch support gives it away.
  const ios = /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);
  const android = /Android/.test(userAgent);
  const platform: DevicePlatform = ios ? "ios" : android ? "android" : /Windows|Macintosh|Linux|CrOS/.test(userAgent) ? "desktop" : "other";
  const browser: DeviceBrowser =
    /SamsungBrowser/.test(userAgent) ? "samsung"
    : /EdgA?\/|EdgiOS/.test(userAgent) ? "edge"
    : /Firefox|FxiOS/.test(userAgent) ? "firefox"
    : /CriOS|Chrome\//.test(userAgent) ? "chrome"
    : /Safari\//.test(userAgent) ? "safari"
    : "other";
  const iosVersion = /OS (\d+)[_.](\d+)/.exec(userAgent) ?? /Version\/(\d+)\.(\d+)/.exec(userAgent);
  const androidVersion = /Android (\d+(?:\.\d+)?)/.exec(userAgent);
  const osVersion = ios && iosVersion ? `${iosVersion[1]}.${iosVersion[2]}` : android && androidVersion ? androidVersion[1] : null;
  return { platform, browser, osVersion };
}

// Whether this device can get attendance notifications, and if not, what the student can do about it.
// - ready: the browser can subscribe now.
// - needs-install: iPhone, which only allows notifications for apps added to the Home Screen.
// - update-ios: iPhone older than iOS 16.4, which has no web notifications at all.
// - unsupported: this browser can't receive web notifications.
export type PushSupport = "ready" | "needs-install" | "update-ios" | "unsupported";

export function pushSupport(device: DeviceSummary, { installed, hasPushApi }: { installed: boolean; hasPushApi: boolean }): PushSupport {
  if (device.platform === "ios") {
    const [major, minor] = (device.osVersion ?? "0.0").split(".").map(Number);
    if (major < 16 || (major === 16 && (minor ?? 0) < 4)) return "update-ios";
    if (!installed) return "needs-install";
  }
  return hasPushApi ? "ready" : "unsupported";
}
