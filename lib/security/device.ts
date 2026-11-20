import { createHash, randomBytes } from "node:crypto";
import type { NextResponse } from "next/server";

// A random per-browser token used only to notice one phone checking in several students in a session.
// It is not tied to the account and holds nothing personal; the database stores only its SHA-256 hash.
export const DEVICE_COOKIE = "cb_device";
const MAX_AGE_SECONDS = 400 * 24 * 60 * 60;

function cookieValue(request: Request, name: string) {
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return decodeURIComponent(rest.join("="));
  }
  return null;
}

// The mobile app keeps its own per-install token and sends it in this header instead of a cookie.
export const DEVICE_HEADER = "x-collegebox-device";

export function readDeviceToken(request: Request) {
  const fromApp = request.headers.get(DEVICE_HEADER);
  if (fromApp && /^[A-Za-z0-9_-]{43}$/.test(fromApp)) return { token: fromApp, isNew: false };
  const existing = cookieValue(request, DEVICE_COOKIE);
  if (existing && /^[A-Za-z0-9_-]{43}$/.test(existing)) return { token: existing, isNew: false };
  return { token: randomBytes(32).toString("base64url"), isNew: true };
}

export function deviceHash(token: string) {
  return createHash("sha256").update(`collegebox-device:${token}`).digest("hex");
}

export function rememberDevice(response: NextResponse, device: { token: string; isNew: boolean }) {
  if (device.isNew) response.cookies.set(DEVICE_COOKIE, device.token, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: MAX_AGE_SECONDS });
  return response;
}
