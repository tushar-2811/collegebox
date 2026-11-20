import { createHash } from "node:crypto";
import { MongoServerError } from "mongodb";
import { after, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db/mongodb";
import { collections } from "@/lib/db/models";
import { describeError, recordError } from "@/lib/monitoring/errors";

const DEFAULT_MAX_BODY_BYTES = 32_768;

export function validateMutationRequest(request: Request, maxBodyBytes = DEFAULT_MAX_BODY_BYTES) {
  if (["GET", "HEAD", "OPTIONS"].includes(request.method)) return null;
  // The origin check stops other websites riding on the browser's session cookie. The mobile app authenticates with a
  // bearer token instead, which a browser never attaches by itself, so it has no Origin to check.
  const mobileApp = /^Bearer\s+\S+$/.test(request.headers.get("authorization") ?? "") && !request.headers.get("cookie");
  const expectedOrigin = process.env.APP_BASE_URL ? new URL(process.env.APP_BASE_URL).origin : new URL(request.url).origin;
  if (!mobileApp && (request.headers.get("origin") !== expectedOrigin || request.headers.get("sec-fetch-site") === "cross-site")) return { status: 403, error: "This request must originate from CollegeBox." };
  if (["POST", "PATCH", "PUT"].includes(request.method) && request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") return { status: 415, error: "Use an application/json request." };
  const length = Number(request.headers.get("content-length") ?? 0);
  if (!Number.isFinite(length) || length < 0 || length > maxBodyBytes) return { status: 413, error: "Request is too large." };
  return null;
}

async function bodyFits(request: Request, maxBodyBytes: number) {
  const reader = request.clone().body?.getReader();
  if (!reader) return true;
  let bytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return true;
      bytes += value.byteLength;
      if (bytes > maxBodyBytes) {
        await Promise.all([reader.cancel(), request.body?.cancel()]);
        return false;
      }
    }
  } finally { reader.releaseLock(); }
}

export async function consumeRateLimit(namespace: string, identity: string, limit: number, now = Date.now()) {
  const minute = Math.floor(now / 60_000);
  const key = createHash("sha256").update(`${namespace}:${identity}:${minute}`).digest("hex");
  const expiresAt = new Date((minute + 2) * 60_000);
  const bucket = collections(await getDatabase()).rateLimitBuckets;
  const update = { $inc: { hits: 1 }, $setOnInsert: { key, expiresAt } };
  let result;
  try {
    result = await bucket.findOneAndUpdate({ key }, update, { upsert: true, returnDocument: "after" });
  } catch (error) {
    if (!(error instanceof MongoServerError) || error.code !== 11000) throw error;
    result = await bucket.findOneAndUpdate({ key }, { $inc: { hits: 1 } }, { returnDocument: "after" });
  }
  return { allowed: Boolean(result && result.hits <= limit), retryAfter: Math.max(1, Math.ceil(((minute + 1) * 60_000 - now) / 1000)) };
}

export function withApiGuard<Arguments extends unknown[]>(handler: (request: Request, ...args: Arguments) => Promise<Response>, options: { limit?: number; recentAdmin?: boolean; skipRateLimit?: boolean; maxBodyBytes?: number } = {}) {
  return async (request: Request, ...args: Arguments) => {
    try {
      const maxBodyBytes = options.maxBodyBytes ?? DEFAULT_MAX_BODY_BYTES;
      const invalid = validateMutationRequest(request, maxBodyBytes);
      if (invalid) return NextResponse.json({ error: invalid.error }, { status: invalid.status });
      if (["POST", "PATCH", "PUT"].includes(request.method) && !await bodyFits(request, maxBodyBytes)) return NextResponse.json({ error: "Request is too large." }, { status: 413 });
      const user = options.skipRateLimit ? null : await getCurrentUser();
      const path = new URL(request.url).pathname;
      const forwarded = process.env.VERCEL ? request.headers.get("x-vercel-forwarded-for") : process.env.TRUST_PROXY === "true" ? request.headers.get("x-forwarded-for") : null;
      const identity = user?.id ?? forwarded?.split(",")[0]?.trim() ?? "anonymous";
      if (!options.skipRateLimit) {
        const rate = await consumeRateLimit(`${request.method}:${path.replace(/[a-f0-9]{24}/g, ":id")}`, identity, options.limit ?? 60);
        if (!rate.allowed) return NextResponse.json({ error: "Too many requests. Please wait and try again." }, { status: 429, headers: { "retry-after": String(rate.retryAfter) } });
      }
      if (options.recentAdmin && (user?.role === "admin" || user?.isPlatformOperator) && (!user.authenticatedAt || Date.now() - user.authenticatedAt > 30 * 60_000)) return NextResponse.json({ error: "Sign out and sign in again before this administrator action." }, { status: 403 });
      const response = await handler(request, ...args);
      response.headers.set("cache-control", "private, no-store");
      response.headers.set("x-content-type-options", "nosniff");
      return response;
    } catch (error) {
      if (error instanceof SyntaxError) return NextResponse.json({ error: "Request body must contain valid JSON." }, { status: 400 });
      if (error instanceof MongoServerError && error.code === 11000) return NextResponse.json({ error: "This record already exists. Refresh before retrying." }, { status: 409 });
      console.error("API request failed", { type: error instanceof Error ? error.name : "UnknownError" });
      // After the response, so a database outage doesn't also hold up the error reply (outside a request, now).
      const report = () => recordError({ source: "api", route: new URL(request.url).pathname, method: request.method, message: describeError(error) });
      try { after(report); } catch { void report(); }
      return NextResponse.json({ error: "The service is temporarily unavailable. Please try again." }, { status: 503 });
    }
  };
}