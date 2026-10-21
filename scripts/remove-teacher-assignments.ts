import { loadEnvConfig } from "@next/env";
import { MongoClient } from "mongodb";

async function removeTeacherAssignments() {
  loadEnvConfig(process.cwd());
  const connectionString = process.env.MONGODB_URI;
  if (!connectionString) throw new Error("MONGODB_URI is not configured.");
  const client = new MongoClient(connectionString);
  try {
    const database = client.db(process.env.MONGODB_DB || "collegebox");
    const exists = (await database.listCollections({ name: "teacherAssignments" }, { nameOnly: true }).toArray()).length > 0;
    if (!exists) {
      process.stdout.write("teacherAssignments is already absent.\n");
      return;
    }
    const recordCount = await database.collection("teacherAssignments").countDocuments();
    await database.collection("teacherAssignments").drop();
    process.stdout.write(`Removed teacherAssignments and ${recordCount} obsolete assignment records.\n`);
  } finally {
    await client.close();
  }
}

removeTeacherAssignments().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
