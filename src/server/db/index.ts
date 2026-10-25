/// <reference types="node" />

import { type ClientSession, type Db, MongoClient } from "mongodb";
import { getEnvVariable } from "@/lib/env";
import {
  type AccountDoc,
  type BookmarkDoc,
  COLLECTIONS,
  type NotificationDoc,
  type PhotographerContactDoc,
  type PhotographerDoc,
  type PhotographerEventDoc,
  type PhotographerSpecialityDoc,
  type PhotographerUploadDoc,
  type SessionDoc,
  type SpecialityDoc,
  type UserDoc,
  type VerificationDoc,
} from "@/server/db/schema";

const connectionString = getEnvVariable("MONGODB_URI");

if (!connectionString) {
  throw new Error("MONGODB_URI is required to initialize photographers4u/db");
}

const databaseName = process.env.MONGODB_DB_NAME || "photographers4u";

declare global {
  // eslint-disable-next-line no-var
  var mongoClient: MongoClient | undefined;
}

const connectionOptions = {
  maxPoolSize: process.env.NODE_ENV === "production" ? 10 : 5,
};

if (!global.mongoClient) {
  global.mongoClient = new MongoClient(connectionString, connectionOptions);
}

export const client: MongoClient = global.mongoClient;

const db: Db = client.db(databaseName);

export const collections = {
  user: db.collection<UserDoc>(COLLECTIONS.user),
  session: db.collection<SessionDoc>(COLLECTIONS.session),
  account: db.collection<AccountDoc>(COLLECTIONS.account),
  verification: db.collection<VerificationDoc>(COLLECTIONS.verification),
  bookmark: db.collection<BookmarkDoc>(COLLECTIONS.bookmark),
  photographer: db.collection<PhotographerDoc>(COLLECTIONS.photographer),
  photographerContact: db.collection<PhotographerContactDoc>(
    COLLECTIONS.photographerContact,
  ),
  photographerSpeciality: db.collection<PhotographerSpecialityDoc>(
    COLLECTIONS.photographerSpeciality,
  ),
  photographerUpload: db.collection<PhotographerUploadDoc>(
    COLLECTIONS.photographerUpload,
  ),
  speciality: db.collection<SpecialityDoc>(COLLECTIONS.speciality),
  notification: db.collection<NotificationDoc>(COLLECTIONS.notification),
  photographerEvent: db.collection<PhotographerEventDoc>(
    COLLECTIONS.photographerEvent,
  ),
};

/**
 * A MongoDB session bound to an active transaction. DAL functions accept it as
 * an optional last argument; omitting it runs the operation outside of any
 * transaction (the equivalent of the old `executor = db` default).
 */
export type DBSession = ClientSession;
export type DBClient = DBSession | undefined;

/**
 * Runs `fn` inside a multi-document transaction (requires a replica set).
 * Transient errors such as write conflicts are retried by the driver.
 */
export async function withTransaction<T>(
  fn: (session: DBSession) => Promise<T>,
): Promise<T> {
  const session = client.startSession();

  try {
    return await session.withTransaction(fn);
  } finally {
    await session.endSession();
  }
}

export default db;

/**
 * `Promise.all` that is safe inside a transaction. MongoDB does not support
 * concurrent operations on one session, so with a session the tasks run one
 * after another; without one they still run in parallel.
 */
export async function runAll<
  const TTasks extends readonly (() => Promise<unknown> | unknown)[],
>(
  session: DBClient,
  tasks: TTasks,
): Promise<{ -readonly [K in keyof TTasks]: Awaited<ReturnType<TTasks[K]>> }> {
  type Results = {
    -readonly [K in keyof TTasks]: Awaited<ReturnType<TTasks[K]>>;
  };

  if (!session) {
    return (await Promise.all(tasks.map((task) => task()))) as Results;
  }

  const results: unknown[] = [];

  for (const task of tasks) {
    results.push(await task());
  }

  return results as Results;
}
