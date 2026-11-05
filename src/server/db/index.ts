/// <reference types="node" />

import dns from "node:dns";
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
  type StudioClientRequestDoc,
  type StudioDataRecordDoc,
  type StudioDeliveryDoc,
  type StudioDoc,
  type StudioEnquiryDoc,
  type StudioLandingVisitDoc,
  type StudioMemberDoc,
  type StudioProjectDoc,
  type StudioQuotationDoc,
  type StudioTaskDoc,
  type StudioTransactionDoc,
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

/**
 * `mongodb+srv://` needs a DNS SRV lookup, which Node does with its own
 * resolver (c-ares), not the OS one. Some home routers advertise themselves
 * as an IPv6 link-local DNS server (`fe80::…`) that answers SRV queries with
 * garbage, failing every connection with `querySrv EBADRESP`. Point Node at
 * explicit resolvers instead: `MONGODB_DNS_SERVERS` if set, otherwise public
 * DNS in development. Only affects `dns.resolve*`, not normal host lookups.
 */
function configureSrvDns() {
  if (!connectionString?.startsWith("mongodb+srv://")) return;

  const configured = process.env.MONGODB_DNS_SERVERS?.split(",")
    .map((server) => server.trim())
    .filter(Boolean);
  const servers = configured?.length
    ? configured
    : process.env.NODE_ENV === "production"
      ? null
      : ["1.1.1.1", "8.8.8.8"];

  if (servers) dns.setServers(servers);
}

if (!global.mongoClient) {
  configureSrvDns();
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
  studio: db.collection<StudioDoc>(COLLECTIONS.studio),
  studioMember: db.collection<StudioMemberDoc>(COLLECTIONS.studioMember),
  studioEnquiry: db.collection<StudioEnquiryDoc>(COLLECTIONS.studioEnquiry),
  studioProject: db.collection<StudioProjectDoc>(COLLECTIONS.studioProject),
  studioTransaction: db.collection<StudioTransactionDoc>(
    COLLECTIONS.studioTransaction,
  ),
  studioQuotation: db.collection<StudioQuotationDoc>(
    COLLECTIONS.studioQuotation,
  ),
  studioTask: db.collection<StudioTaskDoc>(COLLECTIONS.studioTask),
  studioClientRequest: db.collection<StudioClientRequestDoc>(
    COLLECTIONS.studioClientRequest,
  ),
  studioDataRecord: db.collection<StudioDataRecordDoc>(
    COLLECTIONS.studioDataRecord,
  ),
  studioLandingVisit: db.collection<StudioLandingVisitDoc>(
    COLLECTIONS.studioLandingVisit,
  ),
  studioDelivery: db.collection<StudioDeliveryDoc>(COLLECTIONS.studioDelivery),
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
