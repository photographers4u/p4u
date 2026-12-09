/// <reference types="node" />

import dns from "node:dns";
import { type ClientSession, type Db, MongoClient } from "mongodb";
import { getEnvVariable } from "@/lib/env";
import {
  type AccountDoc,
  type AdminBroadcastDoc,
  type BillingEventDoc,
  type BillingPaymentDoc,
  type BookmarkDoc,
  COLLECTIONS,
  type NotificationDoc,
  type PhotographerContactDoc,
  type PhotographerDoc,
  type PhotographerEventDoc,
  type PhotographerReviewDoc,
  type PhotographerSpecialityDoc,
  type PhotographerUploadDoc,
  type PlatformCounterDoc,
  type PlatformPlanDoc,
  type PlatformSettingDoc,
  type SessionDoc,
  type SiteEventDoc,
  type SitePageviewDoc,
  type SiteSessionDoc,
  type SpecialityDoc,
  type StaffActivityDoc,
  type StaffNoteDoc,
  type StudioClientRequestDoc,
  type StudioDataRecordDoc,
  type StudioDeliveryDoc,
  type StudioDoc,
  type StudioEnquiryDoc,
  type StudioInvoiceDoc,
  type StudioLandingVisitDoc,
  type StudioMemberDoc,
  type StudioProjectDoc,
  type StudioQuotationDoc,
  type StudioSheetDoc,
  type StudioSheetPhotoDoc,
  type StudioSubscriptionDoc,
  type StudioTaskDoc,
  type StudioTransactionDoc,
  type UserDeviceDoc,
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

/**
 * With driver 7, if the first (automatic) connection attempt fails, for
 * example because the server started before MongoDB was reachable after a
 * reboot, sleep or network blip, the client is left closed: every later
 * operation throws `MongoTopologyClosedError: Topology is closed` until the
 * process restarts, even once MongoDB is back. An explicit `connect()`
 * recovers it, so reconnect in the background, with backoff, whenever the
 * topology closes without `close()` having been called.
 */
function keepConnected(mongoClient: MongoClient) {
  let closedOnPurpose = false;
  let delay = 500;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const close = mongoClient.close.bind(mongoClient);
  mongoClient.close = (...args: Parameters<MongoClient["close"]>) => {
    closedOnPurpose = true;
    if (timer) clearTimeout(timer);
    return close(...args);
  };

  const scheduleReconnect = () => {
    if (closedOnPurpose || timer) return;
    timer = setTimeout(async () => {
      timer = null;
      try {
        await mongoClient.connect();
        delay = 500;
      } catch (error) {
        console.error(
          `[db] MongoDB still unreachable, retrying in ${Math.round(delay / 1000)}s`,
          error instanceof Error ? error.message : error,
        );
        delay = Math.min(delay * 2, 30_000);
        scheduleReconnect();
      }
    }, delay);
    // Never keep a script alive just to reconnect.
    timer.unref?.();
  };

  mongoClient.on("topologyClosed", scheduleReconnect);
}

if (!global.mongoClient) {
  configureSrvDns();
  global.mongoClient = new MongoClient(connectionString, connectionOptions);
  keepConnected(global.mongoClient);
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
  staffActivity: db.collection<StaffActivityDoc>(COLLECTIONS.staffActivity),
  staffNote: db.collection<StaffNoteDoc>(COLLECTIONS.staffNote),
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
  studioInvoice: db.collection<StudioInvoiceDoc>(COLLECTIONS.studioInvoice),
  photographerReview: db.collection<PhotographerReviewDoc>(
    COLLECTIONS.photographerReview,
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
  siteSession: db.collection<SiteSessionDoc>(COLLECTIONS.siteSession),
  sitePageview: db.collection<SitePageviewDoc>(COLLECTIONS.sitePageview),
  siteEvent: db.collection<SiteEventDoc>(COLLECTIONS.siteEvent),
  platformPlan: db.collection<PlatformPlanDoc>(COLLECTIONS.platformPlan),
  studioSubscription: db.collection<StudioSubscriptionDoc>(
    COLLECTIONS.studioSubscription,
  ),
  billingPayment: db.collection<BillingPaymentDoc>(COLLECTIONS.billingPayment),
  billingEvent: db.collection<BillingEventDoc>(COLLECTIONS.billingEvent),
  platformCounter: db.collection<PlatformCounterDoc>(
    COLLECTIONS.platformCounter,
  ),
  platformSetting: db.collection<PlatformSettingDoc>(
    COLLECTIONS.platformSetting,
  ),
  studioSheet: db.collection<StudioSheetDoc>(COLLECTIONS.studioSheet),
  studioSheetPhoto: db.collection<StudioSheetPhotoDoc>(
    COLLECTIONS.studioSheetPhoto,
  ),
  userDevice: db.collection<UserDeviceDoc>(COLLECTIONS.userDevice),
  adminBroadcast: db.collection<AdminBroadcastDoc>(COLLECTIONS.adminBroadcast),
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
