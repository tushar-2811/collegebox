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

const decisionSchema = z.discriminatedUnion("decision", [
  z.object({ decision: z.literal("approve"), note: z.string().trim().max(200).optional() }),
  z.object({ decision: z.literal("reject"), note: z.string().trim().min(2, "Give the student a reason for rejecting.").max(200) }),
]);


async function decideRegularization(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  if (user.role !== "teacher" || !user.onboardingComplete || !user.activeInstitutionId) return NextResponse.json({ error: "Only the session's teacher can review this request." }, { status: 403 });
  const { id } = await params;
  if (!ObjectId.isValid(id)) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const parsed = decisionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Choose approve or reject." }, { status: 400 });

  const institutionId = new ObjectId(user.activeInstitutionId);
  const teacherId = new ObjectId(user.id);
  const requestId = new ObjectId(id);
  const data = collections(await getDatabase());
  const pending = await data.regularizationRequests.findOne({ _id: requestId, institutionId });
  if (!pending) return NextResponse.json({ error: "Request not found." }, { status: 404 });
  if (!pending.teacherId.equals(teacherId)) return NextResponse.json({ error: "Only the session's teacher can review this request." }, { status: 403 });
  if (pending.status !== "PENDING") return NextResponse.json({ error: "This request has already been reviewed." }, { status: 409 });

  const now = new Date();
  const approve = parsed.data.decision === "approve";
  const note = parsed.data.note || null;
  try {
    await withTransaction(async (database, transaction) => {
      await requireActiveTeacher(database, transaction, institutionId, teacherId);
      await applyRegularizationDecision(database, transaction, { institutionId, teacherId, requestId, approve, note, now });
      return true;
    });
  } catch (error) {
    if (error instanceof DecisionConflict) return NextResponse.json({ error: error.message }, { status: 409 });
    throw error;
  }
  afterResponse(async () => notifyRegularizationDecisions(await getDatabase(), institutionId, teacherId, [requestId]), "Decision notifications failed");
  return NextResponse.json({ ok: true, status: approve ? "APPROVED" : "REJECTED" });
}

export const PATCH = withApiGuard(decideRegularization, { limit: 120 });
