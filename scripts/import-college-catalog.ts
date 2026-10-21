import { readFileSync } from "node:fs";
import { loadEnvConfig } from "@next/env";
import { MongoClient, ObjectId, type Db } from "mongodb";
import { z } from "zod";
import { catalogSchema, mergeDomains, type CollegeCatalog } from "../lib/domain/academic-catalog";
export { catalogSchema };
export type { CollegeCatalog };

function normalize(value: string) {
  return value.trim().toLowerCase();
}

export async function upsertCollegeCatalog(database: Db, input: CollegeCatalog) {
  const catalog = catalogSchema.parse(input);
  const now = new Date();
  const institution = await database.collection("institutions").findOneAndUpdate(
    { slug: { $in: [catalog.college.slug, ...catalog.college.legacySlugs] } },
    {
      $set: { name: catalog.college.name, slug: catalog.college.slug, timezone: catalog.college.timezone, registrationStatus: "APPROVED", status: "ACTIVE", updatedAt: now },
      $setOnInsert: { createdAt: now },
    },
    { upsert: true, returnDocument: "after" },
  );
  if (!institution) throw new Error("College could not be imported.");

  let semesterCount = 0;
  let batchCount = 0;
  let classCount = 0;
  let subjectCount = 0;
  for (const programInput of catalog.programs) {
    const normalizedNames = [programInput.name, ...programInput.legacyNames].map(normalize);
    const existingProgram = await database.collection("programs").findOne({
      institutionId: institution._id,
      $or: [{ normalizedName: { $in: normalizedNames } }, { code: programInput.code }],
    });
    const domains = mergeDomains(Array.isArray(existingProgram?.domains) ? existingProgram.domains : [], programInput.domains);
    const programId = existingProgram?._id ?? new ObjectId();
    await database.collection("programs").updateOne(
      { _id: programId },
      {
        $set: { institutionId: institution._id, name: programInput.name, normalizedName: normalize(programInput.name), code: programInput.code, durationYears: programInput.durationYears, domains, status: "ACTIVE", updatedAt: now },
        $setOnInsert: { createdAt: now },
      },
      { upsert: true },
    );

    for (const subjectInput of programInput.subjects) {
      const code = subjectInput.code.toUpperCase();
      await database.collection("subjects").updateOne(
        { institutionId: institution._id, programId, code },
        {
          $set: { name: subjectInput.name, status: "ACTIVE", updatedAt: now },
          $setOnInsert: { institutionId: institution._id, programId, code, createdAt: now },
        },
        { upsert: true },
      );
      subjectCount += 1;
    }

    const semesterIds = new Map<number, ObjectId>();
    for (const semesterInput of programInput.semesters) {
      const name = semesterInput.name ?? `Semester ${semesterInput.number}`;
      const semester = await database.collection("academicTerms").findOneAndUpdate(
        { institutionId: institution._id, programId, sequenceNumber: semesterInput.number },
        {
          $set: { name, normalizedName: normalize(name), status: "ACTIVE", updatedAt: now },
          $setOnInsert: { institutionId: institution._id, programId, sequenceNumber: semesterInput.number, createdAt: now },
        },
        { upsert: true, returnDocument: "after" },
      );
      if (!semester) throw new Error(`Semester could not be imported: ${programInput.name} semester ${semesterInput.number}`);
      semesterIds.set(semesterInput.number, semester._id);
      semesterCount += 1;
    }

    for (const batchInput of programInput.batches) {
      const endYear = batchInput.startYear + programInput.durationYears;
      const activeTermId = semesterIds.get(batchInput.activeSemesterNumber);
      if (!activeTermId) throw new Error(`${programInput.name} batch ${batchInput.startYear}-${endYear} has an invalid active semester.`);
      await database.collection("batches").updateOne(
        { institutionId: institution._id, programId, startYear: batchInput.startYear, endYear },
        {
          $set: { label: `${batchInput.startYear}-${endYear}`, activeTermId, status: "ACTIVE", updatedAt: now },
          $setOnInsert: { institutionId: institution._id, programId, startYear: batchInput.startYear, endYear, createdAt: now },
        },
        { upsert: true },
      );
      batchCount += 1;
    }
    classCount += programInput.domains.reduce((total, domain) => total + domain.classes.length, 0);
  }

  return { college: catalog.college.name, programCount: catalog.programs.length, semesterCount, batchCount, classCount, subjectCount };
}

async function importCatalog() {
  loadEnvConfig(process.cwd());
  const sourcePath = process.argv[2];
  if (!sourcePath) throw new Error("Usage: npm run db:import-catalog -- /absolute/path/to/catalog.json");
  const catalog = catalogSchema.parse(JSON.parse(readFileSync(sourcePath, "utf8")));
  const connectionString = process.env.MONGODB_URI;
  if (!connectionString) throw new Error("MONGODB_URI is not configured.");

  const client = new MongoClient(connectionString);
  try {
    const result = await upsertCollegeCatalog(client.db(process.env.MONGODB_DB || "collegebox"), catalog);
    process.stdout.write(`Imported approved catalog for ${result.college}: ${result.programCount} programs, ${result.subjectCount} subjects, ${result.semesterCount} semesters, ${result.batchCount} batches, ${result.classCount} classes.\n`);
  } finally {
    await client.close();
  }
}

if (process.argv[1]?.endsWith("import-college-catalog.ts")) {
  importCatalog().catch((error) => {
    if (error instanceof z.ZodError) process.stderr.write(`${JSON.stringify(error.flatten().fieldErrors)}\n`);
    else process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  });
}
