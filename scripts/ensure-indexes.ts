import { loadEnvConfig } from "@next/env";
import { MongoClient } from "mongodb";
import { collectionValidators, managedIndexes, obsoleteIndexes, schemaCollectionNames } from "../lib/db/schema";

async function ensureDatabaseSchema() {
  loadEnvConfig(process.cwd());
  const connectionString = process.env.MONGODB_URI;
  if (!connectionString) throw new Error("MONGODB_URI is not configured.");

  const client = new MongoClient(connectionString);
  try {
    const database = client.db(process.env.MONGODB_DB || "collegebox");
    const existing = new Set((await database.listCollections({}, { nameOnly: true }).toArray()).map((item) => item.name));

    for (const name of schemaCollectionNames) {
      const validator = { $jsonSchema: collectionValidators[name] };
      if (existing.has(name)) {
        await database.command({ collMod: name, validator, validationLevel: "strict", validationAction: "error" });
      } else {
        await database.createCollection(name, { validator, validationLevel: "strict", validationAction: "error" });
      }
    }

    for (const [collectionName, indexNames] of Object.entries(obsoleteIndexes)) {
      const indexes = await database.collection(collectionName).indexes();
      for (const indexName of indexNames ?? []) {
        if (indexes.some((index) => index.name === indexName)) {
          await database.collection(collectionName).dropIndex(indexName);
        }
      }
    }

    for (const index of managedIndexes) {
      await database.collection(index.collection).createIndex(index.key, index.options);
    }

    process.stdout.write(`CollegeBox schema ready: ${schemaCollectionNames.length} validated collections and ${managedIndexes.length} managed indexes.\n`);
  } finally {
    await client.close();
  }
}

ensureDatabaseSchema().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
