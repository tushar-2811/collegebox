import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { ObjectId, type ClientSession, type Db } from "mongodb";
import { Resend } from "resend";
import { z } from "zod";
import { collections, type EmailOutboxDocument, type EncryptedLocation } from "@/lib/db/models";

const messageSchema = z.object({ subject: z.string().min(1).max(200), html: z.string().max(80_000), text: z.string().max(80_000) });
export type EmailMessage = z.infer<typeof messageSchema>;

function encryptionKey() {
  const secret = process.env.EMAIL_ENCRYPTION_KEY;
  if (!secret || secret.length < 32) throw new Error("Email encryption is not configured.");
  return createHash("sha256").update(secret).digest();
}

export function emailConfigured() {
  return Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM && (process.env.EMAIL_ENCRYPTION_KEY?.length ?? 0) >= 32 && process.env.APP_BASE_URL);
}

export function emailOrigin() {
  const origin = new URL(process.env.APP_BASE_URL ?? "http://localhost:3000");
  if (process.env.NODE_ENV === "production" && origin.protocol !== "https:") throw new Error("Production email links require HTTPS.");
  if (origin.username || origin.password || origin.pathname !== "/" || origin.search || origin.hash) throw new Error("Configure an application origin, not a path.");
  return origin.origin;
}

export function encryptEmail(message: EmailMessage): EncryptedLocation {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(messageSchema.parse(message)), "utf8"), cipher.final()]);
  return { algorithm: "AES-256-GCM", keyVersion: 1, ciphertext: ciphertext.toString("base64"), iv: iv.toString("base64"), tag: cipher.getAuthTag().toString("base64") };
}

export function decryptEmail(payload: EncryptedLocation) {
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(payload.iv, "base64"));
  decipher.setAuthTag(Buffer.from(payload.tag, "base64"));
  return messageSchema.parse(JSON.parse(Buffer.concat([decipher.update(Buffer.from(payload.ciphertext, "base64")), decipher.final()]).toString("utf8")));
}

export function escapeEmailText(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]!);
}

export function invitationMessage(college: string, role: string, url: string): EmailMessage {
  const text = `You have been invited to join ${college} on CollegeBox as ${role}.\n\nAccept your invitation: ${url}\n\nSign in using this invited Google account. This link expires in seven days and can be accepted only once. If you did not expect it, ignore this email.\n\nCollegeBox - attendance without a biometric device.`;
  return { subject: `Invitation to ${college} on CollegeBox`.slice(0, 200), text, html: `<h1>Join ${escapeEmailText(college)}</h1><p>You have been invited as ${escapeEmailText(role)}.</p><p><a href="${escapeEmailText(url)}">Accept invitation</a></p><p>Use your invited Google account. The link expires in seven days and works once. Ignore unexpected invitations.</p><p>CollegeBox - attendance without a biometric device.</p>` };
}

export async function queueEmail(database: Db, transaction: ClientSession, input: { institutionId: ObjectId; recipient: string; kind: EmailOutboxDocument["kind"]; message: EmailMessage; inviteId?: ObjectId; inviteVersion?: number }) {
  if (!emailConfigured()) return null;
  const now = new Date();
  const id = new ObjectId();
  await collections(database).emailOutbox.insertOne({
    _id: id, institutionId: input.institutionId, recipient: z.email().parse(input.recipient), kind: input.kind,
    status: "QUEUED", attempts: 0, encryptedPayload: encryptEmail(input.message), payloadExpiresAt: new Date(now.getTime() + 6 * 60 * 60_000), nextAttemptAt: now,
    ...(input.inviteId ? { inviteId: input.inviteId, inviteVersion: input.inviteVersion } : {}),
    createdAt: now, updatedAt: now, expiresAt: new Date(now.getTime() + 30 * 24 * 60 * 60_000),
  }, { session: transaction });
  return id;
}

export async function cancelInviteEmails(database: Db, transaction: ClientSession, institutionId: ObjectId, inviteId: ObjectId) {
  await collections(database).emailOutbox.updateMany({ institutionId, inviteId, status: { $in: ["QUEUED", "PROCESSING", "FAILED"] } }, { $set: { status: "CANCELLED", updatedAt: new Date() }, $unset: { encryptedPayload: "", leaseUntil: "" } }, { session: transaction });
}

export async function processEmailOutbox(database: Db, limit = 10) {
  if (!emailConfigured()) return { configured: false, sent: 0, failed: 0 };
  const data = collections(database);
  const now = new Date();
  await data.emailOutbox.updateMany({ encryptedPayload: { $exists: true }, payloadExpiresAt: { $lte: now }, status: { $in: ["QUEUED", "PROCESSING", "FAILED"] } }, { $set: { status: "FAILED", lastError: "PAYLOAD_EXPIRED", updatedAt: now }, $unset: { encryptedPayload: "", leaseUntil: "" } });
  const provider = new Resend(process.env.RESEND_API_KEY);
  const started = Date.now();
  let sent = 0;
  let failed = 0;
  for (let index = 0; index < limit && Date.now() - started < 45_000; index += 1) {
    const clock = new Date();
    const job = await data.emailOutbox.findOneAndUpdate({
      $or: [{ status: "QUEUED" }, { status: "PROCESSING", leaseUntil: { $lte: clock } }],
      nextAttemptAt: { $lte: clock }, payloadExpiresAt: { $gt: clock }, attempts: { $lt: 5 }, encryptedPayload: { $exists: true },
    }, { $set: { status: "PROCESSING", leaseUntil: new Date(clock.getTime() + 120_000), updatedAt: clock }, $inc: { attempts: 1 } }, { sort: { createdAt: 1 }, returnDocument: "after" });
    if (!job) break;
    if (job.inviteId && !await data.staffInvites.findOne({ _id: job.inviteId, institutionId: job.institutionId, status: "ACTIVE", expiresAt: { $gt: clock }, deliveryVersion: job.inviteVersion })) {
      await data.emailOutbox.updateOne({ _id: job._id, status: "PROCESSING" }, { $set: { status: "CANCELLED", updatedAt: clock }, $unset: { encryptedPayload: "", leaseUntil: "" } });
      continue;
    }
    try {
      const message = decryptEmail(job.encryptedPayload!);
      const result = await provider.emails.send({ from: process.env.EMAIL_FROM!, to: job.recipient, ...message, tags: [{ name: "outbox_id", value: job._id.toHexString() }] }, { idempotencyKey: `collegebox-email-${job._id}` });
      if (result.error || !result.data?.id) throw new Error("Provider rejected delivery.");
      await data.emailOutbox.updateOne({ _id: job._id, status: "PROCESSING" }, { $set: { status: "SENT", providerMessageId: result.data.id, lastError: null, updatedAt: new Date() }, $unset: { encryptedPayload: "", leaseUntil: "" } });
      await data.emailOutbox.updateOne({ _id: job._id }, { $unset: { encryptedPayload: "", leaseUntil: "" } });
      sent += 1;
    } catch {
      const terminal = job.attempts >= 5;
      await data.emailOutbox.updateOne({ _id: job._id, status: "PROCESSING" }, {
        $set: { status: terminal ? "FAILED" : "QUEUED", lastError: "DELIVERY_FAILED", nextAttemptAt: new Date(Date.now() + 2 ** job.attempts * 60_000), updatedAt: new Date() },
        $unset: { leaseUntil: "", ...(terminal ? { encryptedPayload: "" } : {}) },
      });
      failed += 1;
    }
  }
  return { configured: true, sent, failed };
}