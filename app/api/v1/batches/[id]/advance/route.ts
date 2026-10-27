import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { withTransaction } from "@/lib/db/mongodb";
import { advanceBatchInTransaction } from "@/lib/data/batch-advance";
import { withApiGuard } from "@/lib/security/api-guard";
import { finalizeExpiredSessions } from "@/lib/data/session-lifecycle";

const advanceSchema = z.object({ termId: z.string().refine(ObjectId.isValid) });

async function advanceBatch(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin" || !user.onboardingComplete || !user.activeInstitutionId) return NextResponse.json({ error: "An active college administrator is required." }, { status: 403 });
  const { id } = await params;
  const parsed = advanceSchema.safeParse(await request.json());
  if (!ObjectId.isValid(id) || !parsed.success) return NextResponse.json({ error: "Choose a valid batch and next semester." }, { status: 400 });
  const institutionId = new ObjectId(user.activeInstitutionId);
  const batchId = new ObjectId(id);
  const termId = new ObjectId(parsed.data.termId);
  await finalizeExpiredSessions({ institutionId });
  const result = await withTransaction((database, session) => advanceBatchInTransaction(database, session, { institutionId, batchId, actorId: new ObjectId(user.id), targetTermId: termId }));
  return "error" in result ? NextResponse.json({ error: result.error }, { status: result.status }) : NextResponse.json({ ok: true, ...result });
}

export const POST = withApiGuard(advanceBatch, { limit: 5, recentAdmin: true });