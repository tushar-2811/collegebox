import { loadEnvConfig } from "@next/env";
import { MongoClient } from "mongodb";
import { z } from "zod";

async function createOperator() {
  loadEnvConfig(process.cwd());
  const index = process.argv.indexOf("--email");
  const email = z.email().parse(index >= 0 ? process.argv[index + 1]?.trim().toLowerCase() : undefined);
  if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI is not configured.");
  const client = new MongoClient(process.env.MONGODB_URI);
  try {
    const database = client.db(process.env.MONGODB_DB || "collegebox");
    const user = await database.collection("users").findOne({ normalizedEmail: email, status: "ACTIVE" });
    if (!user) throw new Error("The intended operator must sign in with Google first. Apply the schema to the correct environment before provisioning access.");
    const now = new Date();
    await database.collection("platformOperators").updateOne({ userId: user._id }, { $set: { status: "ACTIVE", updatedAt: now }, $setOnInsert: { createdAt: now } }, { upsert: true });
    process.stdout.write("Platform operator access provisioned. Sign in again to review college applications.\n");
  } finally { await client.close(); }
}

createOperator().catch(() => { process.stderr.write("Operator provisioning failed. Check the email, database environment, existing account and schema.\n"); process.exitCode = 1; });