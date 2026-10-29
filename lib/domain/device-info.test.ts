import { describe, expect, it } from "vitest";
import { describeDevice, pushSupport } from "./device-info";

const iphoneSafari = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1";
const iphoneChrome = "Mozilla/5.0 (iPhone; CPU iPhone OS 16_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/120.0.6099.119 Mobile/15E148 Safari/604.1";
const androidChrome = "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Mobile Safari/537.36";
const samsung = "Mozilla/5.0 (Linux; Android 13; SM-A536E) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/24.0 Chrome/117.0.0.0 Mobile Safari/537.36";
const ipadAsMac = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Safari/605.1.15";
const windowsEdge = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36 Edg/125.0.0.0";

describe("device summary", () => {
  it("recognises phones, browsers and OS versions", () => {
    expect(describeDevice(iphoneSafari, 5)).toEqual({ platform: "ios", browser: "safari", osVersion: "17.4" });
    expect(describeDevice(iphoneChrome, 5)).toEqual({ platform: "ios", browser: "chrome", osVersion: "16.2" });
    expect(describeDevice(androidChrome, 5)).toEqual({ platform: "android", browser: "chrome", osVersion: "14" });
    expect(describeDevice(samsung, 5)).toEqual({ platform: "android", browser: "samsung", osVersion: "13" });
    expect(describeDevice(ipadAsMac, 5)).toEqual({ platform: "ios", browser: "safari", osVersion: "17.2" });
    expect(describeDevice(ipadAsMac, 0)).toMatchObject({ platform: "desktop", browser: "safari" });
    expect(describeDevice(windowsEdge)).toEqual({ platform: "desktop", browser: "edge", osVersion: null });
  });

  it("says whether notifications can work and what to do if not", () => {
    expect(pushSupport(describeDevice(androidChrome), { installed: false, hasPushApi: true })).toBe("ready");
    expect(pushSupport(describeDevice(iphoneSafari, 5), { installed: false, hasPushApi: false })).toBe("needs-install");
    expect(pushSupport(describeDevice(iphoneSafari, 5), { installed: true, hasPushApi: true })).toBe("ready");
    expect(pushSupport(describeDevice(iphoneChrome, 5), { installed: true, hasPushApi: false })).toBe("update-ios");
    expect(pushSupport(describeDevice(windowsEdge), { installed: false, hasPushApi: false })).toBe("unsupported");
  });
});
