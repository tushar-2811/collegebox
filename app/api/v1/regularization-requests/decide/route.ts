import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { getDatabase, withTransaction } from "@/lib/db/mongodb";
import { collections } from "@/lib/db/models";
import { applyRegularizationDecision, DecisionConflict, requireActiveTeacher } from "@/lib/data/regularization-decisions";
import { withApiGuard } from "@/lib/security/api-guard";
import { afterResponse } from "@/lib/server/after-response";
import { notifyRegularizationDecisions } from "@/lib/push/decision-notices";

const id = z.string().refine(ObjectId.isValid);
const inputSchema = z.object({
  approve: z.array(id).max(60).default([]),
  reject: z.array(id).max(60).default([]),
  note: z.string().trim().max(200).optional(),
}).refine((input) => input.approve.length + input.reject.length > 0, "Choose at least one session.")
  .refine((input) => !input.reject.length || (input.note?.length ?? 0) >= 2, { message: "Give the student a reason for the sessions you reject.", path: ["note"] })
  .refine((input) => !input.approve.some((value) => input.reject.includes(value)), "A session can't be both approved and rejected.");

// Decides several sessions of a subject-wise request at once: approve some, reject the rest.
async function decideMany(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  if (user.role !== "teacher" || !user.onboardingComplete || !user.activeInstitutionId) return NextResponse.json({ error: "Only the session's teacher can review these requests." }, { status: 403 });
  const parsed = inputSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Choose sessions to approve or reject." }, { status: 400 });
  const institutionId = new ObjectId(user.activeInstitutionId);
  const teacherId = new ObjectId(user.id);
  const decisions = [...parsed.data.approve.map((value) => ({ requestId: new ObjectId(value), approve: true })), ...parsed.data.reject.map((value) => ({ requestId: new ObjectId(value), approve: false }))];
  const owned = await collections(await getDatabase()).regularizationRequests.countDocuments({ institutionId, teacherId, _id: { $in: decisions.map((decision) => decision.requestId) } });
  if (owned !== decisions.length) return NextResponse.json({ error: "You can only review requests for sessions you took." }, { status: 403 });
  const now = new Date();
  try {
    await withTransaction(async (database, transaction) => {
      await requireActiveTeacher(database, transaction, institutionId, teacherId);
      for (const decision of decisions) {
        await applyRegularizationDecision(database, transaction, { institutionId, teacherId, requestId: decision.requestId, approve: decision.approve, note: decision.approve ? null : parsed.data.note ?? null, now });
      }
      return true;
    });
  } catch (error) {
    if (error instanceof DecisionConflict) return NextResponse.json({ error: error.message }, { status: 409 });
    throw error;
  }
  afterResponse(async () => notifyRegularizationDecisions(await getDatabase(), institutionId, teacherId, decisions.map((decision) => decision.requestId)), "Decision notifications failed");
  return NextResponse.json({ ok: true, approved: parsed.data.approve.length, rejected: parsed.data.reject.length });
}

export const POST = withApiGuard(decideMany, { limit: 60 });
