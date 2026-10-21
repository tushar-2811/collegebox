import { loadEnvConfig } from "@next/env";
import { MongoClient } from "mongodb";
import { upsertCollegeCatalog, type CollegeCatalog } from "./import-college-catalog";

const classes = (code: string, count: number) => Array.from({ length: count }, (_, index) => ({
  name: `${code}-${index + 1}`,
  code: `${code}-${index + 1}`,
}));

const programs: CollegeCatalog["programs"] = [
  {
    name: "B.Tech",
    code: "BTECH",
    legacyNames: ["B Tech", "BTech"],
    durationYears: 4,
    semesters: Array.from({ length: 8 }, (_, index) => ({ number: index + 1, name: `Semester ${index + 1}` })),
    domains: [
      { name: "Computer Science and Engineering", code: "CSE", classes: classes("CSE", 3) },
      { name: "Electronics and Communication Engineering", code: "ECE", classes: classes("ECE", 3) },
      { name: "Electrical Engineering", code: "EE", classes: classes("EE", 2) },
      { name: "Information Technology", code: "IT", classes: classes("IT", 3) },
    ],
    subjects: [
      { name: "Operating Systems", code: "OS-2212" },
      { name: "Data Structures and Algorithms", code: "DSA-1203" },
      { name: "Database Management Systems", code: "DBMS-2204" },
      { name: "Engineering Mathematics", code: "MTH-1101" },
    ],
    batches: [
      { startYear: 2023, activeSemesterNumber: 7 },
      { startYear: 2024, activeSemesterNumber: 5 },
      { startYear: 2025, activeSemesterNumber: 3 },
      { startYear: 2026, activeSemesterNumber: 1 },
    ],
  },
  {
    name: "M.Tech",
    code: "MTECH",
    legacyNames: ["M Tech", "MTech"],
    durationYears: 2,
    semesters: Array.from({ length: 4 }, (_, index) => ({ number: index + 1, name: `Semester ${index + 1}` })),
    domains: [
      { name: "Computer Science and Engineering", code: "CSE", classes: classes("CSE", 2) },
      { name: "Electronics and Communication Engineering", code: "ECE", classes: classes("ECE", 2) },
      { name: "Information Technology", code: "IT", classes: classes("IT", 2) },
    ],
    subjects: [
      { name: "Advanced Algorithms", code: "AA-5101" },
      { name: "Research Methodology", code: "RM-5102" },
      { name: "Distributed Systems", code: "DS-5201" },
      { name: "Machine Learning", code: "ML-5202" },
    ],
    batches: [
      { startYear: 2025, activeSemesterNumber: 3 },
      { startYear: 2026, activeSemesterNumber: 1 },
    ],
  },
  {
    name: "BBA",
    code: "BBA",
    legacyNames: [],
    durationYears: 3,
    semesters: Array.from({ length: 6 }, (_, index) => ({ number: index + 1, name: `Semester ${index + 1}` })),
    domains: [
      { name: "Finance", code: "FIN", classes: classes("FIN", 2) },
      { name: "Marketing", code: "MKT", classes: classes("MKT", 2) },
      { name: "Human Resources", code: "HR", classes: classes("HR", 2) },
    ],
    subjects: [
      { name: "Principles of Management", code: "POM-1101" },
      { name: "Financial Accounting", code: "FA-1102" },
      { name: "Marketing Management", code: "MM-1201" },
      { name: "Business Economics", code: "BE-1202" },
    ],
    batches: [
      { startYear: 2024, activeSemesterNumber: 5 },
      { startYear: 2025, activeSemesterNumber: 3 },
      { startYear: 2026, activeSemesterNumber: 1 },
    ],
  },
];

const colleges: CollegeCatalog["college"][] = [
  {
    name: "Maharaja Surajmal Institute of Technology",
    slug: "maharaja-surajmal-institute-of-technology",
    legacySlugs: ["maharaja-surajmal-insititute-of-technology"],
    timezone: "Asia/Kolkata",
  },
  {
    name: "Maharaja Agrasen Institute of Technology",
    slug: "maharaja-agrasen-institute-of-technology",
    legacySlugs: [],
    timezone: "Asia/Kolkata",
  },
  {
    name: "Guru Tegh Bahadur Institute of Technology",
    slug: "guru-tegh-bahadur-institute-of-technology",
    legacySlugs: [],
    timezone: "Asia/Kolkata",
  },
];

async function seedTestCatalog() {
  loadEnvConfig(process.cwd());
  const connectionString = process.env.MONGODB_URI;
  if (!connectionString) throw new Error("MONGODB_URI is not configured.");
  const client = new MongoClient(connectionString);
  try {
    const database = client.db(process.env.MONGODB_DB || "collegebox");
    const results = [];
    for (const college of colleges) {
      results.push(await upsertCollegeCatalog(database, { college, programs }));
    }
    const expiredBatches = await database.collection("batches").updateMany(
      { endYear: { $lte: new Date().getFullYear() }, status: "ACTIVE" },
      { $set: { status: "INACTIVE", updatedAt: new Date() } },
    );
    const totals = results.reduce((total, result) => ({
      programs: total.programs + result.programCount,
      semesters: total.semesters + result.semesterCount,
      batches: total.batches + result.batchCount,
      classes: total.classes + result.classCount,
      subjects: total.subjects + result.subjectCount,
    }), { programs: 0, semesters: 0, batches: 0, classes: 0, subjects: 0 });
    process.stdout.write(`Test catalog ready: ${results.length} colleges, ${totals.programs} programs, ${totals.subjects} program subjects, ${totals.semesters} semesters, ${totals.batches} seeded batches, ${totals.classes} embedded classes; ${expiredBatches.modifiedCount} ended batches deactivated.\n`);
  } finally {
    await client.close();
  }
}

seedTestCatalog().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
