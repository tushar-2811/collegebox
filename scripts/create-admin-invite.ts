import { loadEnvConfig } from "@next/env";
import { createHash, randomBytes } from "node:crypto";
import { MongoClient } from "mongodb";

function argument(name: string) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

async function createAdminInvite() {
  loadEnvConfig(process.cwd());
  const connectionString = process.env.MONGODB_URI;
  if (!connectionString) throw new Error("MONGODB_URI is not configured.");
  const institutionSlug = argument("--institution");
  if (!institutionSlug) throw new Error("Pass the registered college slug with --institution <slug>.");
  const normalizedEmail = argument("--email")?.trim().toLowerCase() || null;
  const appBaseUrl = (argument("--base-url") || process.env.APP_BASE_URL || "http://localhost:3000").replace(/\/$/, "");

  const client = new MongoClient(connectionString);
  try {
    const database = client.db(process.env.MONGODB_DB || "collegebox");
    const institution = await database.collection("institutions").findOne({ slug: institutionSlug, registrationStatus: "APPROVED", status: "ACTIVE" });
    if (!institution) throw new Error(`No active registered college found for slug "${institutionSlug}".`);

    const now = new Date();
    const activeFilter = { institutionId: institution._id, normalizedEmail, role: "admin", status: "ACTIVE" };
    await database.collection("staffInvites").updateMany(
      { ...activeFilter, expiresAt: { $lte: now } },
      { $set: { status: "REVOKED", updatedAt: now } },
    );
    if (await database.collection("staffInvites").findOne({ ...activeFilter, expiresAt: { $gt: now } })) {
      throw new Error("An active administrator invitation already exists for this college and email scope.");
    }

    const token = randomBytes(32).toString("base64url");
    const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60_000);
    await database.collection("staffInvites").insertOne({
      institutionId: institution._id,
      normalizedEmail,
      tokenHash: createHash("sha256").update(token).digest("hex"),
      role: "admin",
      status: "ACTIVE",
      expiresAt,
      createdAt: now,
      updatedAt: now,
    });

    process.stdout.write(`Administrator invite for ${institution.name}\n${appBaseUrl}/invite/${token}\nExpires: ${expiresAt.toISOString()}\n`);
  } finally {
    await client.close();
  }
}

createAdminInvite().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
