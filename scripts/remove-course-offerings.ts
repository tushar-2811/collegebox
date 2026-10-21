import { loadEnvConfig } from "@next/env";
import { MongoClient, type Document } from "mongodb";
import { collectionValidators, managedIndexes } from "../lib/db/schema";

async function removeCourseOfferings() {
  loadEnvConfig(process.cwd());
  const connectionString = process.env.MONGODB_URI;
  if (!connectionString) throw new Error("MONGODB_URI is not configured.");

  const client = new MongoClient(connectionString);
  try {
    const database = client.db(process.env.MONGODB_DB || "collegebox");
    const existing = new Set((await database.listCollections({}, { nameOnly: true }).toArray()).map((item) => item.name));
    const attendanceSessions = database.collection("attendanceSessions");
    const migrations: { session: Document; next: Document }[] = [];

    if (existing.has("attendanceSessions")) {
      const sessions = await attendanceSessions.find().toArray();
      for (const session of sessions) {
        const [program, batch, term] = await Promise.all([
          database.collection("programs").findOne({ _id: session.programId, institutionId: session.institutionId }),
          database.collection("batches").findOne({ _id: session.batchId, institutionId: session.institutionId, programId: session.programId }),
          database.collection("academicTerms").findOne({ _id: session.termId, institutionId: session.institutionId, programId: session.programId }),
        ]);
        const domain = program?.domains?.find((candidate: Document) => candidate.classes?.some((candidateClass: Document) => candidateClass._id.equals(session.classId)));
        const classOption = domain?.classes?.find((candidate: Document) => candidate._id.equals(session.classId));
        if (!program || !batch || !term || !domain || !classOption) {
          throw new Error(`Attendance session ${session._id.toString()} does not resolve to a valid program, batch, semester, and class.`);
        }
        migrations.push({
          session,
          next: {
            programName: String(program.name),
            batchLabel: String(batch.label),
            termName: String(term.name),
            domainId: domain._id,
            domainName: String(domain.name),
            className: String(classOption.name),
            classCode: String(classOption.code),
            updatedAt: new Date(),
          },
        });
      }

      await database.command({ collMod: "attendanceSessions", validationLevel: "off" });
      if (migrations.length) {
        await attendanceSessions.bulkWrite(migrations.map(({ session, next }) => ({
          updateOne: {
            filter: { _id: session._id },
            update: {
              $set: next,
              $unset: { offeringId: "", subjectId: "", subjectName: "", subjectCode: "" },
            },
          },
        })));
      }
      const legacySessions = await attendanceSessions.countDocuments({
        $or: [
          { offeringId: { $exists: true } },
          { subjectId: { $exists: true } },
          { subjectName: { $exists: true } },
          { subjectCode: { $exists: true } },
          { programName: { $exists: false } },
          { batchLabel: { $exists: false } },
          { termName: { $exists: false } },
          { classCode: { $exists: false } },
        ],
      });
      if (legacySessions) throw new Error(`${legacySessions} attendance sessions still use the legacy course-offering shape.`);
      await database.command({ collMod: "attendanceSessions", validator: { $jsonSchema: collectionValidators.attendanceSessions }, validationLevel: "strict", validationAction: "error" });

      const sessionIndexes = await attendanceSessions.indexes();
      const oldIndex = "institutionId_1_offeringId_1_openedAt_-1";
      if (sessionIndexes.some((index) => index.name === oldIndex)) await attendanceSessions.dropIndex(oldIndex);
      for (const index of managedIndexes.filter((candidate) => candidate.collection === "attendanceSessions")) {
        await attendanceSessions.createIndex(index.key, index.options);
      }
    }

    const removedOfferingCount = existing.has("courseOfferings") ? await database.collection("courseOfferings").countDocuments() : 0;
    if (existing.has("courseOfferings")) await database.collection("courseOfferings").drop();

    process.stdout.write(`Course offerings removed: ${migrations.length} attendance sessions migrated and ${removedOfferingCount} obsolete offering records deleted.\n`);
  } finally {
    await client.close();
  }
}

removeCourseOfferings().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
