import "server-only";

import { MongoClient, type ClientSession, type Db } from "mongodb";
import { serverEnv } from "@/lib/env";

const globalForMongo = globalThis as typeof globalThis & {
  collegeBoxMongo?: Promise<MongoClient>;
};

export async function getMongoClient(): Promise<MongoClient> {
  if (!serverEnv.MONGODB_URI) {
    throw new Error("MONGODB_URI is not configured. Add it to the server environment before starting CollegeBox.");
  }

  globalForMongo.collegeBoxMongo ??= new MongoClient(serverEnv.MONGODB_URI, {
    minPoolSize: 0,
    maxPoolSize: 10,
    maxIdleTimeMS: 60_000,
    serverSelectionTimeoutMS: 5_000,
    connectTimeoutMS: 5_000,
    retryReads: true,
    retryWrites: true,
  }).connect().catch((error: unknown) => {
    globalForMongo.collegeBoxMongo = undefined;
    throw error;
  });
  return globalForMongo.collegeBoxMongo;
}

export async function getDatabase(): Promise<Db> {
  const client = await getMongoClient();
  return client.db(serverEnv.MONGODB_DB);
}

export async function withTransaction<T>(work: (database: Db, session: ClientSession) => Promise<T>): Promise<T> {
  const client = await getMongoClient();
  const session = client.startSession();
  let result: T | undefined;
  try {
    await session.withTransaction(async () => {
      result = await work(client.db(serverEnv.MONGODB_DB), session);
    });
    if (result === undefined) throw new Error("The database transaction did not produce a result.");
    return result;
  } finally {
    await session.endSession();
  }
}
