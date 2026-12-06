import {
  type Entitlements,
  type PlanInterval,
  planIntervalValues,
  type SubscriptionStatus,
  subscriptionStatusValues,
} from "@/lib/plans";
import type { PrimaryKeyFields, TimestampFields } from "../helpers/base-column";
import { collectionName } from "../helpers/create-table";
import {
  defineCollection,
  enumField,
  field,
  intField,
  jsonSchema,
} from "../helpers/mongo";

/** A plan a super admin sells (Admin -> Plans). */
export type PlatformPlanDoc = PrimaryKeyFields &
  TimestampFields & {
    name: string;
    slug: string;
    description: string | null;
    pricePaise: number;
    interval: PlanInterval;
    trialDays: number;
    isActive: boolean;
    sortOrder: number;
    /** Extra marketing lines shown on the plan card. */
    features: string[];
    entitlements: Entitlements;
    createdBy: string | null;
  };

export type SubscriptionHistoryEntry = {
  at: Date;
  event: string;
  note?: string | null;
};

/**
 * One UPI Autopay mandate (Cashfree subscription) or one manual grant
 * ("comp") for a studio. The studio's plan is its most recent live row.
 */
export type StudioSubscriptionDoc = PrimaryKeyFields &
  TimestampFields & {
    studioId: string;
    planId: string;
    /** The plan as it was bought; later admin edits don't change it. */
    plan: {
      name: string;
      pricePaise: number;
      interval: PlanInterval;
      entitlements: Entitlements;
    };
    provider: "cashfree" | "manual";
    status: SubscriptionStatus;
    /** Our Cashfree subscription_id (p4u_...); null for manual grants. */
    gatewayId: string | null;
    cfSubscriptionId: string | null;
    /** Cashfree's own status (ACTIVE, ON_HOLD, CANCELLED...). */
    gatewayStatus: string | null;
    /** "test" (sandbox) or "live": the keys this mandate belongs to. */
    mode: "test" | "live" | null;
    trialDays: number;
    firstChargeAt: Date | null;
    activatedAt: Date | null;
    /** Pro lasts until here (plus the debit grace); moves on each debit. */
    currentPeriodEnd: Date | null;
    pastDueSince: Date | null;
    endedAt: Date | null;
    cancelReason: string | null;
    startedBy: string | null;
    note: string | null;
    history: SubscriptionHistoryEntry[];
  };

/** One successful debit: billing history and the P4U receipt. */
export type BillingPaymentDoc = PrimaryKeyFields &
  TimestampFields & {
    studioId: string;
    subscriptionId: string;
    /** Cashfree cf_payment_id: one row per debit, however often we hear. */
    cfPaymentId: string;
    amountPaise: number;
    paidAt: Date;
    periodEnd: Date;
    /** P4U-0001: receipt number from the platform counter. */
    number: number;
    planName: string;
  };

/** Raw Cashfree webhook log; the unique key makes a replay a no-op. */
export type BillingEventDoc = PrimaryKeyFields & {
  type: string;
  gatewayId: string | null;
  signatureValid: boolean;
  /** Signature headers and raw body, to re-check a failed delivery. */
  delivery?: {
    timestamp: string | null;
    signature: string | null;
    version: string | null;
    contentType: string | null;
    raw: string | null;
  };
  payload: unknown;
  receivedAt: Date;
  processedAt: Date | null;
  error: string | null;
};

/** Platform-wide settings an admin can change (e.g. Cashfree mode). */
export type PlatformSettingDoc = {
  _id: string;
  value: string;
  updatedBy: string | null;
  updatedAt: Date;
};

/** Platform-wide sequence numbers (receipt numbers). */
export type PlatformCounterDoc = { _id: string; seq: number };

export const platformPlan = defineCollection({
  name: collectionName("platform_plan"),
  validator: jsonSchema(
    ["name", "slug", "pricePaise", "interval", "isActive", "entitlements"],
    {
      name: field("string"),
      slug: field("string"),
      pricePaise: intField(),
      interval: enumField(planIntervalValues),
      isActive: field("bool"),
      entitlements: { bsonType: "object" },
    },
  ),
  indexes: [
    { key: { slug: 1 }, name: "platform_plan_slug_unique", unique: true },
    { key: { isActive: 1, sortOrder: 1 }, name: "platform_plan_list_idx" },
  ],
});

export const studioSubscription = defineCollection({
  name: collectionName("studio_subscription"),
  validator: jsonSchema(["studioId", "planId", "provider", "status"], {
    studioId: field("string"),
    planId: field("string"),
    provider: enumField(["cashfree", "manual"]),
    status: enumField(subscriptionStatusValues),
  }),
  indexes: [
    {
      key: { studioId: 1, createdAt: -1 },
      name: "studio_subscription_studio_idx",
    },
    {
      key: { gatewayId: 1 },
      name: "studio_subscription_gateway_unique",
      unique: true,
      partialFilterExpression: { gatewayId: { $type: "string" } },
    },
    { key: { status: 1 }, name: "studio_subscription_status_idx" },
  ],
});

export const billingPayment = defineCollection({
  name: collectionName("billing_payment"),
  validator: jsonSchema(
    ["studioId", "subscriptionId", "cfPaymentId", "amountPaise", "paidAt"],
    {
      studioId: field("string"),
      subscriptionId: field("string"),
      cfPaymentId: field("string"),
      amountPaise: intField(),
      paidAt: field("date"),
    },
  ),
  indexes: [
    {
      key: { cfPaymentId: 1 },
      name: "billing_payment_cf_unique",
      unique: true,
    },
    { key: { studioId: 1, paidAt: -1 }, name: "billing_payment_studio_idx" },
  ],
});

export const billingEvent = defineCollection({
  name: collectionName("billing_event"),
  validator: jsonSchema(["type", "receivedAt"], {
    type: field("string"),
    receivedAt: field("date"),
  }),
  indexes: [
    { key: { receivedAt: -1 }, name: "billing_event_received_idx" },
    { key: { gatewayId: 1 }, name: "billing_event_gateway_idx" },
  ],
});

export const platformCounter = defineCollection({
  name: collectionName("platform_counter"),
  validator: jsonSchema(["seq"], { seq: intField() }),
  indexes: [],
});

export const platformSetting = defineCollection({
  name: collectionName("platform_setting"),
  validator: jsonSchema(["value"], { value: field("string") }),
  indexes: [],
});
