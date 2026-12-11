import "server-only";

import db, { collections } from "@/server/db";
import { collectionName } from "@/server/db/helpers/create-table";

/**
 * Read-only view of the studio subscription (Cashfree) collections.
 *
 * These collections are written by the billing code that runs in production,
 * which does not live in this repository. They are deliberately left out of
 * `collectionDefinitions`, so `pnpm db:indexes` never touches their indexes
 * or validators. The types below describe what production stores; every
 * field the admin pages rely on is optional or nullable so that a change to
 * the billing code degrades a column, not the page.
 */

export type BillingInterval = "month" | "year" | (string & {});

export type PlatformPlanDoc = {
  _id: string;
  slug: string;
  name: string;
  description?: string | null;
  pricePaise: number;
  interval: BillingInterval;
  trialDays?: number | null;
  isActive?: boolean;
  sortOrder?: number;
  createdAt?: Date;
};

export type SubscriptionHistoryEntry = {
  at: Date;
  event: string;
  note?: string | null;
};

export type StudioSubscriptionDoc = {
  _id: string;
  studioId: string;
  planId?: string | null;
  /** Snapshot of the plan when the studio subscribed. */
  plan?: {
    name?: string;
    pricePaise?: number;
    interval?: BillingInterval;
  } | null;
  provider?: string | null;
  status: string;
  gatewayId?: string | null;
  cfSubscriptionId?: string | null;
  gatewayStatus?: string | null;
  mode?: string | null;
  trialDays?: number | null;
  firstChargeAt?: Date | null;
  activatedAt?: Date | null;
  currentPeriodEnd?: Date | null;
  pastDueSince?: Date | null;
  endedAt?: Date | null;
  cancelReason?: string | null;
  startedBy?: string | null;
  note?: string | null;
  history?: SubscriptionHistoryEntry[];
  createdAt: Date;
  updatedAt?: Date;
};

/** No payment has been stored yet, so this shape is a best guess. */
export type BillingPaymentDoc = {
  _id: string;
  studioId?: string | null;
  subscriptionId?: string | null;
  cfPaymentId?: string | null;
  amountPaise?: number | null;
  amount?: number | null;
  currency?: string | null;
  status?: string | null;
  method?: string | null;
  paidAt?: Date | null;
  failureReason?: string | null;
  createdAt?: Date | null;
};

export type BillingEventDoc = {
  _id: string;
  type?: string | null;
  gatewayId?: string | null;
  signatureValid?: boolean;
  receivedAt: Date;
  processedAt?: Date | null;
  error?: string | null;
};

const billing = {
  plan: db.collection<PlatformPlanDoc>(collectionName("platform_plan")),
  subscription: db.collection<StudioSubscriptionDoc>(
    collectionName("studio_subscription"),
  ),
  payment: db.collection<BillingPaymentDoc>(collectionName("billing_payment")),
  event: db.collection<BillingEventDoc>(collectionName("billing_event")),
};

const EVENT_LIMIT = 50;

export const studioBillingDal = {
  listPlans() {
    return billing.plan
      .find({}, { sort: { sortOrder: 1, createdAt: 1 } })
      .toArray();
  },

  /** Plans offered to new studios; a plan without `isActive` counts as active. */
  listActivePlans() {
    return billing.plan
      .find(
        { isActive: { $ne: false } },
        { sort: { sortOrder: 1, createdAt: 1 } },
      )
      .toArray();
  },

  listSubscriptions() {
    return billing.subscription.find({}, { sort: { createdAt: -1 } }).toArray();
  },

  /** The studio's most recent subscription, if it ever had one. */
  getLatestSubscription(studioId: string) {
    return billing.subscription.findOne(
      { studioId },
      { sort: { createdAt: -1 }, projection: { status: 1, plan: 1 } },
    );
  },

  listPayments() {
    return billing.payment
      .find({}, { sort: { paidAt: -1, createdAt: -1 } })
      .toArray();
  },

  /** Webhook log without the raw delivery (it carries signatures). */
  listRecentEvents() {
    return billing.event
      .find(
        {},
        {
          sort: { receivedAt: -1 },
          limit: EVENT_LIMIT,
          projection: {
            type: 1,
            gatewayId: 1,
            signatureValid: 1,
            receivedAt: 1,
            processedAt: 1,
            error: 1,
          },
        },
      )
      .toArray();
  },

  listStudios(ids: string[]) {
    if (ids.length === 0) return Promise.resolve([]);
    return collections.studio
      .find(
        { _id: { $in: ids } },
        { projection: { name: 1, city: 1, kind: 1, ownerId: 1 } },
      )
      .toArray();
  },

  listUsers(ids: string[]) {
    if (ids.length === 0) return Promise.resolve([]);
    return collections.user
      .find({ _id: { $in: ids } }, { projection: { name: 1, email: 1 } })
      .toArray();
  },
};
