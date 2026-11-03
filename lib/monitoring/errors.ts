import { createHash } from "node:crypto";
import type { ObjectId } from "mongodb";
import { getDatabase } from "@/lib/db/mongodb";
import { collections, type ErrorEventDocument } from "@/lib/db/models";
import { sendAlert } from "@/lib/monitoring/alert";

const KEEP_DAYS = 30;
// One alert per kind of error per this long, however often it repeats.
const ALERT_GAP_MS = 60 * 60 * 1000;

export type ErrorReport = {
  source: ErrorEventDocument["source"];
  route: string;
  message: string;
  method?: string | null;
  digest?: string | null;
  institutionId?: ObjectId | null;
  role?: ErrorEventDocument["role"];
};

// Paths and messages with ids, emails, numbers and long tokens taken out, so the same error groups together and
// nothing personal is stored.
export function normalizeRoute(path: string) {
  return (path.split("?")[0] || "/").replace(/[a-f0-9]{24}/gi, ":id").replace(/\/\d+(?=\/|$)/g, "/:n").slice(0, 200);
}

export function cleanMessage(message: string) {
  return message
    .replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, "<email>")
    .replace(/\b[a-f0-9]{24,}\b/gi, "<id>")
    .replace(/[A-Za-z0-9_-]{40,}/g, "<token>")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 300) || "Unknown error";
}

export function describeError(error: unknown) {
  if (error instanceof Error) return `${error.name}: ${error.message}`;
  return typeof error === "string" ? error : "Unknown error";
}

// Saves an error (grouped with others like it today) and, the first time in an hour, tells the operators' chat.
// Never throws.
export async function recordError(report: ErrorReport) {
  try {
    const route = normalizeRoute(report.route);
    const message = cleanMessage(report.message);
    const now = new Date();
    const day = now.toISOString().slice(0, 10);
    const signature = createHash("sha256").update(`${report.source}|${route}|${message}`).digest("hex").slice(0, 32);
    const data = collections(await getDatabase());
    await data.errorEvents.updateOne(
      { signature, day },
      {
        $inc: { count: 1 },
        $set: { lastAt: now },
        $setOnInsert: { source: report.source, route, message, method: report.method ?? null, digest: report.digest?.slice(0, 64) ?? null, institutionId: report.institutionId ?? null, role: report.role ?? null, firstAt: now, alertedAt: null, expiresAt: new Date(now.getTime() + KEEP_DAYS * 86_400_000) },
      },
      { upsert: true },
    ).catch((error: { code?: number }) => { if (error?.code !== 11000) throw error; });
    // Claim the alert, so two servers reporting the same error at once send one message.
    const claimed = await data.errorEvents.findOneAndUpdate(
      { signature, day, $or: [{ alertedAt: null }, { alertedAt: { $lt: new Date(now.getTime() - ALERT_GAP_MS) } }] },
      { $set: { alertedAt: now } },
      { returnDocument: "after", projection: { count: 1 } },
    );
    if (claimed) {
      const where = `${report.method ? `${report.method} ` : ""}${route}`;
      await sendAlert(`${report.source === "browser" ? "Browser" : "Server"} error on ${where} (${claimed.count}× today)\n${message}`);
    }
  } catch (error) {
    console.error("Error could not be recorded", { type: error instanceof Error ? error.name : "UnknownError" });
  }
}
