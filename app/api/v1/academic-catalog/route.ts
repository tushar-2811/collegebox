import { ObjectId } from "mongodb";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { withTransaction } from "@/lib/db/mongodb";
import { collections } from "@/lib/db/models";
import { academicCatalogSchema, mergeDomains } from "@/lib/domain/academic-catalog";
import { withApiGuard } from "@/lib/security/api-guard";

class CatalogConflict extends Error {}

async function importCatalog(request: Request) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin" || !user.onboardingComplete || !user.activeInstitutionId) return NextResponse.json({ error: "An active college administrator is required." }, { status: 403 });
  const parsed = academicCatalogSchema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid academic catalog." }, { status: 400 });
  const institutionId = new ObjectId(user.activeInstitutionId);
  try {
    const imported = await withTransaction(async (database, session) => {
      const data = collections(database);
      if (!await data.institutions.findOne({ _id: institutionId, status: "ACTIVE", registrationStatus: "APPROVED" }, { session })) throw new CatalogConflict("College access is paused.");
      let batches = 0;
      let terms = 0;
      const now = new Date();
      for (const input of parsed.data.programs) {
        const names = [input.name, ...input.legacyNames].map((name) => name.toLowerCase());
        const matches = await data.programs.find({ institutionId, $or: [{ normalizedName: { $in: names } }, { code: input.code.toUpperCase() }] }, { session }).toArray();
        if (matches.length > 1) throw new CatalogConflict("Program names or aliases match multiple existing programs.");
        const existing = matches[0];
        if (existing && existing.durationYears !== input.durationYears && await data.batches.findOne({ institutionId, programId: existing._id }, { session })) throw new CatalogConflict("A program with existing batches cannot change duration through catalog import.");
        const programId = existing?._id ?? new ObjectId();
        await data.programs.updateOne({ _id: programId, institutionId }, { $set: { name: input.name, normalizedName: input.name.toLowerCase(), code: input.code.toUpperCase(), durationYears: input.durationYears, domains: mergeDomains(existing?.domains ?? [], input.domains), status: "ACTIVE", updatedAt: now }, $setOnInsert: { createdAt: now } }, { upsert: true, session });
        const termIds = new Map<number, ObjectId>();
        for (const semester of input.semesters) {
          const name = semester.name ?? `Semester ${semester.number}`;
          const term = await data.academicTerms.findOneAndUpdate({ institutionId, programId, sequenceNumber: semester.number }, { $set: { name, normalizedName: name.toLowerCase(), status: "ACTIVE", updatedAt: now }, $setOnInsert: { createdAt: now } }, { upsert: true, returnDocument: "after", session });
          if (!term) throw new CatalogConflict("Semester could not be saved.");
          termIds.set(semester.number, term._id); terms += 1;
        }
        for (const batch of input.batches) {
          const endYear = batch.startYear + input.durationYears;
          const activeTermId = termIds.get(batch.activeSemesterNumber)!;
          const current = await data.batches.findOne({ institutionId, programId, startYear: batch.startYear, endYear }, { session });
          if (current && !current.activeTermId.equals(activeTermId)) throw new CatalogConflict("Use semester advancement to change an existing batch's active semester.");
          await data.batches.updateOne({ institutionId, programId, startYear: batch.startYear, endYear }, { $set: { label: `${batch.startYear}-${endYear}`, activeTermId, status: "ACTIVE", updatedAt: now }, $setOnInsert: { createdAt: now } }, { upsert: true, session });
          batches += 1;
        }
        for (const subject of input.subjects) await data.subjects.updateOne({ institutionId, programId, code: subject.code.toUpperCase() }, { $set: { name: subject.name, status: "ACTIVE", updatedAt: now }, $setOnInsert: { createdAt: now } }, { upsert: true, session });
      }
      await data.auditEvents.insertOne({ institutionId, actorId: new ObjectId(user.id), action: "ACADEMIC_CATALOG_IMPORTED", resourceType: "institution", resourceId: institutionId, after: { programs: parsed.data.programs.length, batches, terms }, createdAt: now }, { session });
      return { programs: parsed.data.programs.length, batches, terms };
    });
    return NextResponse.json({ ok: true, ...imported });
  } catch (error) { if (error instanceof CatalogConflict) return NextResponse.json({ error: error.message }, { status: 409 }); throw error; }
}

export const POST = withApiGuard(importCatalog, { limit: 5, recentAdmin: true });