import { NextResponse } from "next/server";
import { Resend } from "resend";
import { getDatabase } from "@/lib/db/mongodb";
import { recordEmailDelivery } from "@/lib/email/delivery";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const secret = process.env.RESEND_WEBHOOK_SECRET;
  if (!secret) return NextResponse.json({ error: "Webhook is not configured." }, { status: 503 });
  if (Number(request.headers.get("content-length") ?? 0) > 65_536) return NextResponse.json({ error: "Payload too large." }, { status: 413 });
  const payload = await request.text();
  if (Buffer.byteLength(payload) > 65_536) return NextResponse.json({ error: "Payload too large." }, { status: 413 });
  let event;
  try {
    event = new Resend(process.env.RESEND_API_KEY ?? "webhook-verification").webhooks.verify({ payload, webhookSecret: secret, headers: { id: request.headers.get("svix-id") ?? "", timestamp: request.headers.get("svix-timestamp") ?? "", signature: request.headers.get("svix-signature") ?? "" } });
  } catch { return NextResponse.json({ error: "Invalid webhook signature." }, { status: 401 }); }
  try { await recordEmailDelivery(await getDatabase(), event); }
  catch { return NextResponse.json({ error: "Delivery update is temporarily unavailable." }, { status: 503 }); }
  return NextResponse.json({ received: true });
}