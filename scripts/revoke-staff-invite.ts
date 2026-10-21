import { loadEnvConfig } from "@next/env";
import { createHash } from "node:crypto";
import { MongoClient } from "mongodb";

function argument(name: string) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

async function revokeStaffInvite() {
  loadEnvConfig(process.cwd());
  const connectionString = process.env.MONGODB_URI;
  if (!connectionString) throw new Error("MONGODB_URI is not configured.");
  const token = argument("--token");
  if (!token) throw new Error("Pass the invitation token with --token <token>.");
  const client = new MongoClient(connectionString);
  try {
    const database = client.db(process.env.MONGODB_DB || "collegebox");
    const now = new Date();
    const result = await database.collection("staffInvites").updateOne(
      { tokenHash: createHash("sha256").update(token).digest("hex"), status: "ACTIVE" },
      { $set: { status: "REVOKED", updatedAt: now } },
    );
    if (result.modifiedCount !== 1) throw new Error("No active invitation matched that token.");
    process.stdout.write("Staff invitation revoked.\n");
  } finally {
    await client.close();
  }
}

revokeStaffInvite().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
