import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { finalizeExpiredSessions } from "@/lib/data/session-lifecycle";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 32) return NextResponse.json({ error: "Scheduler is not configured." }, { status: 503 });
  const received = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  if (received.length !== expected.length || !timingSafeEqual(received, expected)) return NextResponse.json({ error: "Not authorized." }, { status: 401 });
  return NextResponse.json(await finalizeExpiredSessions(), { headers: { "cache-control": "no-store" } });
}