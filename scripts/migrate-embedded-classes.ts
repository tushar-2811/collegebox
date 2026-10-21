import { loadEnvConfig } from "@next/env";
import { MongoClient, ObjectId, type Db, type Document } from "mongodb";

type ClassMapping = {
  institutionId: ObjectId;
  programId: ObjectId;
  batchId: ObjectId;
  domainId: ObjectId;
  domainName: string;
  classId: ObjectId;
  className: string;
};

const domainNames: Record<string, string> = {
  CSE: "Computer Science and Engineering",
  ECE: "Electronics and Communication Engineering",
  EE: "Electrical Engineering",
  IT: "Information Technology",
  FIN: "Finance",
  MKT: "Marketing",
  HR: "Human Resources",
};

function normalize(value: string) {
  return value.trim().toLowerCase();
}

function durationFor(program: Document, batches: Document[]) {
  const durations = batches
    .map((batch) => Number(batch.endYear) - Number(batch.startYear))
    .filter((duration) => Number.isInteger(duration) && duration > 0 && duration <= 10);
  if (durations.length) return Math.max(...durations);
  const name = normalize(String(program.name ?? ""));
  if (name.includes("mtech") || name.includes("m.tech") || name.includes("m tech")) return 2;
  if (name.includes("bba")) return 3;
  return 4;
}

function classIdentity(section: Document) {
  const code = String(section.code ?? "").toUpperCase();
  const name = String(section.name ?? "").toUpperCase();
  const source = /\d/.test(code) ? code : /\d/.test(name) ? name : code || name || "GEN-1";
  const compact = source.replace(/\s+/g, "").replace(/_/g, "-");
  const match = compact.match(/^([A-Z]+)-?(\d+)$/);
  if (match) return { domainCode: match[1], classCode: `${match[1]}-${match[2]}` };
  const domainCode = compact.split("-")[0].replace(/[^A-Z0-9]/g, "") || "GEN";
  return { domainCode, classCode: compact.replace(/[^A-Z0-9-]/g, "") || `${domainCode}-1` };
}

async function relaxValidation(database: Db, collectionNames: string[]) {
  const existing = new Set((await database.listCollections({}, { nameOnly: true }).toArray()).map((item) => item.name));
  for (const collectionName of collectionNames) {
    if (existing.has(collectionName)) {
      await database.command({ collMod: collectionName, validationLevel: "moderate", validationAction: "warn" });
    }
  }
  return existing;
}

async function migrateEmbeddedClasses() {
  loadEnvConfig(process.cwd());
  const connectionString = process.env.MONGODB_URI;
  if (!connectionString) throw new Error("MONGODB_URI is not configured.");
  const client = new MongoClient(connectionString);
  try {
    const database = client.db(process.env.MONGODB_DB || "collegebox");
    const existing = await relaxValidation(database, ["programs", "memberships", "studentEnrollments", "attendanceSessions"]);
    const now = new Date();
    const legacySections = existing.has("sections") ? await database.collection("sections").find().toArray() : [];
    const programs = await database.collection("programs").find().toArray();
    const batches = await database.collection("batches").find().toArray();
    const batchesByProgram = new Map<string, Document[]>();
    for (const batch of batches) {
      const key = batch.programId?.toString();
      if (key) batchesByProgram.set(key, [...(batchesByProgram.get(key) ?? []), batch]);
    }
    const batchById = new Map(batches.map((batch) => [batch._id.toString(), batch]));
    const sectionsByProgram = new Map<string, Document[]>();
    for (const section of legacySections) {
      const batch = batchById.get(section.batchId?.toString());
      const programId = section.programId ?? batch?.programId;
      if (programId) sectionsByProgram.set(programId.toString(), [...(sectionsByProgram.get(programId.toString()) ?? []), section]);
    }

    const mappings = new Map<string, ClassMapping>();
    let migratedPrograms = 0;
    for (const program of programs) {
      const programBatches = batchesByProgram.get(program._id.toString()) ?? [];
      const programSections = sectionsByProgram.get(program._id.toString()) ?? [];
      const existingDomains = Array.isArray(program.domains) ? program.domains as Document[] : [];
      const domains: Document[] = existingDomains.map((domain) => ({ ...domain, classes: Array.isArray(domain.classes) ? domain.classes : [] }));

      for (const section of programSections) {
        const batch = batchById.get(section.batchId?.toString());
        if (!batch) throw new Error(`Legacy class ${section._id.toString()} has no valid batch.`);
        const identity = classIdentity(section);
        let domain = domains.find((candidate) => String(candidate.code ?? "").toUpperCase() === identity.domainCode);
        if (!domain) {
          const newDomain: Document = {
            _id: new ObjectId(),
            name: domainNames[identity.domainCode] ?? identity.domainCode,
            normalizedName: normalize(domainNames[identity.domainCode] ?? identity.domainCode),
            code: identity.domainCode,
            classes: [],
          };
          domains.push(newDomain);
          domain = newDomain;
        }
        const domainClasses = domain.classes as Document[];
        let classOption = domainClasses.find((candidate) => String(candidate.code ?? "").toUpperCase() === identity.classCode);
        if (!classOption) {
          classOption = {
            _id: section._id,
            name: identity.classCode,
            normalizedName: normalize(identity.classCode),
            code: identity.classCode,
          };
          domainClasses.push(classOption);
        }
        mappings.set(section._id.toString(), {
          institutionId: program.institutionId,
          programId: program._id,
          batchId: batch._id,
          domainId: domain._id,
          domainName: String(domain.name),
          classId: classOption._id,
          className: String(classOption.name),
        });
      }

      if (domains.length === 0) {
        domains.push({
          _id: new ObjectId(),
          name: "General",
          normalizedName: "general",
          code: "GEN",
          classes: [{ _id: new ObjectId(), name: "GEN-1", normalizedName: "gen-1", code: "GEN-1" }],
        });
      }
      const result = await database.collection("programs").updateOne(
        { _id: program._id },
        { $set: { durationYears: durationFor(program, programBatches), domains, updatedAt: now } },
      );
      migratedPrograms += result.modifiedCount;
    }

    let migratedMemberships = 0;
    const memberships = await database.collection("memberships").find({ "studentProfile.sectionId": { $exists: true } }).toArray();
    for (const membership of memberships) {
      const mapping = mappings.get(membership.studentProfile?.sectionId?.toString());
      if (!mapping) throw new Error(`Student membership ${membership._id.toString()} references an unmapped legacy class.`);
      const result = await database.collection("memberships").updateOne(
        { _id: membership._id },
        { $set: { "studentProfile.domainId": mapping.domainId, "studentProfile.classId": mapping.classId, updatedAt: now }, $unset: { "studentProfile.sectionId": "" } },
      );
      migratedMemberships += result.modifiedCount;
    }

    let migratedEnrollments = 0;
    const enrollments = await database.collection("studentEnrollments").find({ sectionId: { $exists: true } }).toArray();
    for (const enrollment of enrollments) {
      const mapping = mappings.get(enrollment.sectionId?.toString());
      if (!mapping) throw new Error(`Student enrollment ${enrollment._id.toString()} references an unmapped legacy class.`);
      const result = await database.collection("studentEnrollments").updateOne(
        { _id: enrollment._id },
        { $set: { programId: mapping.programId, batchId: mapping.batchId, domainId: mapping.domainId, classId: mapping.classId, updatedAt: now }, $unset: { sectionId: "" } },
      );
      migratedEnrollments += result.modifiedCount;
    }

    let migratedSessions = 0;
    const sessions = await database.collection("attendanceSessions").find({ sectionId: { $exists: true } }).toArray();
    for (const attendanceSession of sessions) {
      const mapping = mappings.get(attendanceSession.sectionId?.toString());
      if (!mapping) throw new Error(`Attendance session ${attendanceSession._id.toString()} references an unmapped legacy class.`);
      const result = await database.collection("attendanceSessions").updateOne(
        { _id: attendanceSession._id },
        { $set: { programId: mapping.programId, batchId: mapping.batchId, domainId: mapping.domainId, domainName: mapping.domainName, classId: mapping.classId, className: mapping.className, updatedAt: now }, $unset: { sectionId: "", sectionName: "" } },
      );
      migratedSessions += result.modifiedCount;
    }

    const remainingLegacyReferences = await Promise.all([
      database.collection("memberships").countDocuments({ "studentProfile.sectionId": { $exists: true } }),
      database.collection("studentEnrollments").countDocuments({ sectionId: { $exists: true } }),
      database.collection("attendanceSessions").countDocuments({ sectionId: { $exists: true } }),
    ]);
    if (remainingLegacyReferences.some(Boolean)) throw new Error("Legacy class references remain; the sections collection was not removed.");
    if (existing.has("sections")) await database.collection("sections").drop();

    process.stdout.write(`Embedded-class migration complete: ${migratedPrograms} programs, ${migratedMemberships} memberships, ${migratedEnrollments} enrollments, and ${migratedSessions} sessions updated; legacy sections collection removed.\n`);
  } finally {
    await client.close();
  }
}

migrateEmbeddedClasses().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
