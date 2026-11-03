import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { recordError } from "@/lib/monitoring/errors";
import { withApiGuard } from "@/lib/security/api-guard";

const reportSchema = z.object({ message: z.string().trim().min(1).max(500), path: z.string().max(300).startsWith("/") });

// Errors from the browser (a page that crashed, a script that failed), reported by ErrorReporter. A few per minute
// per person at most.
async function reportClientError(request: Request) {
  const parsed = reportSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid report." }, { status: 400 });
  const user = await getCurrentUser().catch(() => null);
  await recordError({ source: "browser", route: parsed.data.path, message: parsed.data.message, institutionId: user?.activeInstitutionId ? new ObjectId(user.activeInstitutionId) : null, role: user?.role ?? null });
  return NextResponse.json({ ok: true });
}

export const POST = withApiGuard(reportClientError, { limit: 10, maxBodyBytes: 2048 });
