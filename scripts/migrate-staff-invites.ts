import { loadEnvConfig } from "@next/env";
import { createHash, randomBytes } from "node:crypto";
import { MongoClient } from "mongodb";

async function migrateStaffInvites() {
  loadEnvConfig(process.cwd());
  const connectionString = process.env.MONGODB_URI;
  if (!connectionString) throw new Error("MONGODB_URI is not configured.");
  const client = new MongoClient(connectionString);
  try {
    const database = client.db(process.env.MONGODB_DB || "collegebox");
    const invites = await database.collection("staffInvites").find({ tokenHash: { $exists: false } }).toArray();
    const now = new Date();
    for (const invite of invites) {
      await database.collection("staffInvites").updateOne(
        { _id: invite._id, tokenHash: { $exists: false } },
        {
          $set: {
            tokenHash: createHash("sha256").update(randomBytes(32)).digest("hex"),
            normalizedEmail: typeof invite.normalizedEmail === "string" ? invite.normalizedEmail : null,
            expiresAt: invite.expiresAt instanceof Date ? invite.expiresAt : now,
            status: invite.status === "ACCEPTED" ? "ACCEPTED" : "REVOKED",
            updatedAt: now,
          },
        },
      );
    }
    process.stdout.write(`Migrated ${invites.length} legacy staff invitation records.\n`);
  } finally {
    await client.close();
  }
}

migrateStaffInvites().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
