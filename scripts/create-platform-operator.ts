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
    const now = new Date();
    // CollegeBox is invite only, so an operator may not have signed in yet. Create the account ahead of time; the
    // placeholder uid is replaced with the real Google uid on their first sign-in, which matches by email.
    await database.collection("users").updateOne({ normalizedEmail: email }, { $setOnInsert: { firebaseUid: `pending:${email}`, email, normalizedEmail: email, displayName: email.split("@")[0], avatarUrl: null, activeInstitutionId: null, status: "ACTIVE", lastLoginAt: now, createdAt: now, updatedAt: now } }, { upsert: true });
    const user = await database.collection("users").findOne({ normalizedEmail: email, status: "ACTIVE" });
    if (!user) throw new Error("This account is not active.");
    await database.collection("platformOperators").updateOne({ userId: user._id }, { $set: { status: "ACTIVE", updatedAt: now }, $setOnInsert: { createdAt: now } }, { upsert: true });
    process.stdout.write("Platform operator access provisioned. Sign in with this Google account to open the operator dashboard.\n");
  } finally { await client.close(); }
}

createOperator().catch(() => { process.stderr.write("Operator provisioning failed. Check the email, database environment, existing account and schema.\n"); process.exitCode = 1; });