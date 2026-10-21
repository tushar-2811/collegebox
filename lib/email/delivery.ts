import { ObjectId, type Db } from "mongodb";
import { z } from "zod";
import { collections, type EmailOutboxDocument } from "@/lib/db/models";

const eventSchema = z.object({
  type: z.enum(["email.sent", "email.delivered", "email.bounced", "email.complained", "email.failed", "email.suppressed"]),
  created_at: z.iso.datetime(),
  data: z.object({ email_id: z.string().min(1), to: z.array(z.email()), tags: z.record(z.string(), z.string()).optional() }),
});

export async function recordEmailDelivery(database: Db, input: unknown) {
  const parsed = eventSchema.safeParse(input);
  if (!parsed.success) return false;
  const event = parsed.data;
  const status: EmailOutboxDocument["status"] = event.type === "email.delivered" ? "DELIVERED" : event.type === "email.sent" ? "SENT" : event.type === "email.failed" ? "FAILED" : "BOUNCED";
  const tag = event.data.tags?.outbox_id;
  const candidates = [{ providerMessageId: event.data.email_id }, ...(tag && ObjectId.isValid(tag) ? [{ _id: new ObjectId(tag), providerMessageId: { $exists: false } }] : [])];
  const excluded = status === "SENT" ? ["CANCELLED", "DELIVERED", "BOUNCED", "FAILED"] : status === "DELIVERED" ? ["CANCELLED", "BOUNCED", "FAILED"] : ["CANCELLED"];
  const clock = new Date(event.created_at);
  const result = await collections(database).emailOutbox.updateOne({
    $and: [{ $or: candidates }, { $or: [{ deliveryEventAt: { $exists: false } }, { deliveryEventAt: { $lte: clock } }] }],
    recipient: { $in: event.data.to }, status: { $nin: excluded as EmailOutboxDocument["status"][] },
  }, { $set: { status, providerMessageId: event.data.email_id, deliveryEventAt: clock, updatedAt: new Date(), lastError: status === "BOUNCED" || status === "FAILED" ? "PROVIDER_DELIVERY_FAILURE" : null }, $unset: { encryptedPayload: "", leaseUntil: "" } });
  return result.modifiedCount > 0;
}