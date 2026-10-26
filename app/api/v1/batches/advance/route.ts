import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { getDatabase, withTransaction } from "@/lib/db/mongodb";
import { collections } from "@/lib/db/models";
import { advanceBatchInTransaction, checkBatchAdvance } from "@/lib/data/batch-advance";
import { finalizeExpiredSessions } from "@/lib/data/session-lifecycle";
import { withApiGuard } from "@/lib/security/api-guard";

const inputSchema = z.object({ batchIds: z.array(z.string().refine(ObjectId.isValid)).min(1).max(50), dryRun: z.boolean().default(true) });

// Advances several batches to their next semester. A dry run returns each batch's preview (next semester, students,
// open invitations and any blocker). The real run advances each batch in its own transaction, so one blocked batch
// doesn't hold back the others, and reports what happened to each.
async function advanceBatches(request: Request) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin" || !user.onboardingComplete || !user.activeInstitutionId) return NextResponse.json({ error: "An active college administrator is required." }, { status: 403 });
  const parsed = inputSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Choose up to 50 batches." }, { status: 400 });
  const institutionId = new ObjectId(user.activeInstitutionId);
  const ids = [...new Set(parsed.data.batchIds)].map((id) => new ObjectId(id));
  await finalizeExpiredSessions({ institutionId });
  const database = await getDatabase();
  const data = collections(database);
  const [batches, programs] = await Promise.all([
    data.batches.find({ _id: { $in: ids }, institutionId, status: "ACTIVE" }).toArray(),
    data.programs.find({ institutionId }, { projection: { name: 1 } }).toArray(),
  ]);
  const programName = (programId: ObjectId) => programs.find((program) => program._id.equals(programId))?.name ?? "Program";

  if (parsed.data.dryRun) {
    const checks = await Promise.all(batches.map((batch) => checkBatchAdvance(database, institutionId, batch, programName(batch.programId))));
    return NextResponse.json({ batches: checks, ready: checks.filter((check) => !check.blocker).length });
  }

  const results = [];
  for (const batch of batches) {
    const result = await withTransaction((transactionDatabase, session) => advanceBatchInTransaction(transactionDatabase, session, { institutionId, batchId: batch._id, actorId: new ObjectId(user.id) }));
    const label = `${programName(batch.programId)} ${batch.label}`;
    results.push("error" in result ? { batchId: batch._id.toString(), label, status: "SKIPPED" as const, reason: result.error } : { batchId: batch._id.toString(), label, status: "ADVANCED" as const, termName: result.termName, students: result.advanced, invitesMoved: result.invitesMoved });
  }
  for (const id of ids) if (!batches.some((batch) => batch._id.equals(id))) results.push({ batchId: id.toString(), label: "Unknown batch", status: "SKIPPED" as const, reason: "Batch not found." });
  return NextResponse.json({ results, advanced: results.filter((result) => result.status === "ADVANCED").length });
}

export const POST = withApiGuard(advanceBatches, { limit: 5, recentAdmin: true });
