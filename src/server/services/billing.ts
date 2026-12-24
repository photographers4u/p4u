import "server-only";

import { randomBytes } from "node:crypto";
import { cache } from "react";
import { env } from "@/lib/env";
import { getContactEmail, normalizePhoneNumber } from "@/lib/phone";
import {
  type Entitlements,
  FREE_ENTITLEMENTS,
  PAST_DUE_GRACE_DAYS,
  type PlanInterval,
  type SubscriptionStatus,
} from "@/lib/plans";
import { collections } from "@/server/db";
import { newId } from "@/server/db/helpers/base-column";
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "@/server/db/helpers/errors";
import { isDuplicateKeyError, toRecord } from "@/server/db/helpers/mongo";
import type {
  PlatformPlanDoc,
  StudioSubscriptionDoc,
} from "@/server/db/schema";
import {
  cancelUpiSubscription,
  cashfreeClient,
  cashfreeConfigured,
  cashfreePersonName,
  cashfreePlanId,
  clientForMode,
  createUpiSubscription,
  ensurePlan,
  fetchSubscription,
  fetchSubscriptionPayments,
  sdkMode,
} from "@/server/payments/cashfree";
import { createNotification } from "@/server/services/notification";
import { requireStudio } from "@/server/services/studio";
import type { CompInput, PlanInput } from "@/zod/schema/billing";

/**
 * Plans & billing (Milestone E). Ported from SalonOS's partner plan: one
 * Cashfree subscription (UPI Autopay mandate) per checkout. Cashfree sends
 * the pre-debit notice, debits each cycle and retries failures itself;
 * webhooks and the daily reconcile keep our rows in step.
 */

const DAY_MS = 86_400_000;
/** UPI may debit a day after the scheduled date (T+1): access runs on. */
const CHARGE_GRACE_MS = 2 * DAY_MS;
/** Rows that can still give access (time decides; see hasAccess). */
const LIVE: SubscriptionStatus[] = [
  "trialing",
  "active",
  "past_due",
  "cancelled",
];
const ENDED_GATEWAY = new Set([
  "CUSTOMER_CANCELLED",
  "CANCELLED",
  "EXPIRED",
  "COMPLETED",
  "LINK_EXPIRED",
  "CARD_EXPIRED",
]);
const ON_HOLD_GATEWAY = new Set(["ON_HOLD"]);

export type SubscriptionRecord = ReturnType<
  typeof toRecord<StudioSubscriptionDoc>
>;
export type PlanRecord = ReturnType<typeof toRecord<PlatformPlanDoc>>;

function addInterval(from: Date, interval: PlanInterval, count = 1) {
  const d = new Date(from);
  if (interval === "year") d.setUTCFullYear(d.getUTCFullYear() + count);
  else d.setUTCMonth(d.getUTCMonth() + count);
  return d;
}

/** Does this row give Pro right now? */
export function hasAccess(
  sub: Pick<
    StudioSubscriptionDoc,
    "status" | "provider" | "currentPeriodEnd" | "pastDueSince"
  >,
  now = Date.now(),
) {
  const end = sub.currentPeriodEnd?.getTime() ?? 0;
  switch (sub.status) {
    case "active":
      return sub.provider === "manual"
        ? now < end
        : now < end + CHARGE_GRACE_MS;
    case "trialing":
      return now < end + CHARGE_GRACE_MS;
    case "past_due":
      return (
        !!sub.pastDueSince &&
        now < sub.pastDueSince.getTime() + PAST_DUE_GRACE_DAYS * DAY_MS
      );
    case "cancelled":
      return now < end;
    default:
      return false;
  }
}

// ---------------------------------------------------------------------------
// Entitlements
// ---------------------------------------------------------------------------

/** The studio's plan right now: its newest row that still gives access. */
export const getCurrentSubscription = cache(
  async (studioId: string): Promise<SubscriptionRecord | null> => {
    const rows = await collections.studioSubscription
      .find({ studioId, status: { $in: LIVE } })
      .sort({ createdAt: -1 })
      .limit(10)
      .toArray();
    const now = Date.now();
    const row = rows.find((r) => hasAccess(r, now));
    return row ? toRecord(row) : null;
  },
);

export const getEntitlements = cache(
  async (studioId: string): Promise<Entitlements> =>
    (await getCurrentSubscription(studioId))?.plan.entitlements ??
    FREE_ENTITLEMENTS,
);

type BooleanEntitlement = {
  [K in keyof Entitlements]: Entitlements[K] extends boolean ? K : never;
}[keyof Entitlements];

/** Guards server code behind a plan feature (e.g. "contactSheet"). */
export async function requireEntitlement(
  studioId: string,
  feature: BooleanEntitlement,
) {
  const entitlements = await getEntitlements(studioId);
  if (!entitlements[feature]) {
    throw new ForbiddenError(
      "This needs a Pro plan. Open Plans & billing to upgrade.",
    );
  }
  return entitlements;
}

/** Search boost per studio, for the nightly ranking job. */
export async function getSearchBoosts(studioIds: string[]) {
  const rows = await collections.studioSubscription
    .find({ studioId: { $in: studioIds }, status: { $in: LIVE } })
    .toArray();
  const now = Date.now();
  const boosts = new Map<string, number>();
  for (const row of rows) {
    if (!hasAccess(row, now)) continue;
    const boost = row.plan.entitlements.searchBoost ?? 0;
    boosts.set(row.studioId, Math.max(boosts.get(row.studioId) ?? 0, boost));
  }
  return boosts;
}

// ---------------------------------------------------------------------------
// Plans (Admin -> Plans)
// ---------------------------------------------------------------------------

export async function listPlans(options: { activeOnly?: boolean } = {}) {
  const rows = await collections.platformPlan
    .find(options.activeOnly ? { isActive: true } : {})
    .sort({ sortOrder: 1, pricePaise: 1 })
    .toArray();
  return rows.map(toRecord);
}

function slugify(name: string) {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 40) || "plan"
  );
}

function planFields(input: PlanInput) {
  return {
    name: input.name,
    description: input.description || null,
    pricePaise: input.priceRupees * 100,
    interval: input.interval,
    trialDays: input.trialDays,
    isActive: input.isActive,
    sortOrder: input.sortOrder,
    features: input.features,
    entitlements: input.entitlements,
  };
}

export async function createPlan(adminId: string, input: PlanInput) {
  const base = slugify(input.name);
  const now = new Date();
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const slug = attempt === 0 ? base : `${base}-${attempt + 1}`;
    try {
      const doc: PlatformPlanDoc = {
        _id: newId(),
        slug,
        ...planFields(input),
        createdBy: adminId,
        createdAt: now,
        updatedAt: now,
      };
      await collections.platformPlan.insertOne(doc);
      return toRecord(doc);
    } catch (error) {
      if (!isDuplicateKeyError(error)) throw error;
    }
  }
  throw new ConflictError("Pick a different plan name.");
}

/**
 * Edits a plan. People already subscribed keep what they bought (their
 * row holds a copy); a new price makes a new Cashfree plan on next checkout.
 */
export async function updatePlan(planId: string, input: PlanInput) {
  const updated = await collections.platformPlan.findOneAndUpdate(
    { _id: planId },
    { $set: { ...planFields(input), updatedAt: new Date() } },
    { returnDocument: "after" },
  );
  if (!updated) throw new NotFoundError("Plan not found.");
  return toRecord(updated);
}

// ---------------------------------------------------------------------------
// Studio: Plans & billing
// ---------------------------------------------------------------------------

async function trialEligible(studioId: string) {
  // A free trial is once per studio: any approved mandate or grant uses it.
  const used = await collections.studioSubscription.findOne(
    { studioId, activatedAt: { $ne: null } },
    { projection: { _id: 1 } },
  );
  return !used;
}

export async function getBillingOverview(studioId: string) {
  const [current, plans, payments, latest, eligible] = await Promise.all([
    getCurrentSubscription(studioId),
    listPlans({ activeOnly: true }),
    collections.billingPayment
      .find({ studioId })
      .sort({ paidAt: -1 })
      .limit(50)
      .toArray(),
    collections.studioSubscription
      .find({ studioId, provider: "cashfree" })
      .sort({ createdAt: -1 })
      .limit(1)
      .next(),
    trialEligible(studioId),
  ]);
  // A checkout started in the last day and not approved yet.
  const pending =
    latest?.status === "pending" &&
    Date.now() - latest.createdAt.getTime() < DAY_MS
      ? toRecord(latest)
      : null;
  return {
    current,
    pending,
    plans,
    payments: payments.map(toRecord),
    trialEligible: eligible,
    configured: await cashfreeConfigured(),
  };
}

/** Starts UPI Autopay for a plan; the page opens Cashfree checkout. */
export async function startCheckout(
  userId: string,
  planId: string,
  source: "web" | "app" = "web",
) {
  const studio = await requireStudio(userId, "billing.manage");
  const plan = await collections.platformPlan.findOne({
    _id: planId,
    isActive: true,
  });
  if (!plan) throw new NotFoundError("That plan isn't available.");

  const current = await getCurrentSubscription(studio.id);
  if (
    current &&
    current.planId === plan._id &&
    (current.status === "active" || current.status === "trialing") &&
    current.provider === "cashfree"
  ) {
    throw new ConflictError("You're already on this plan.");
  }

  const owner = await collections.user.findOne(
    { _id: studio.ownerId },
    { projection: { name: 1, email: 1, phoneNumber: 1 } },
  );
  const phone =
    normalizePhoneNumber(owner?.phoneNumber ?? "") ??
    normalizePhoneNumber(studio.phone ?? "");
  if (!phone) {
    throw new BadRequestError(
      "Add your WhatsApp number in Settings → Account first; UPI Autopay needs it.",
    );
  }

  const c = await cashfreeClient();
  const cfPlanId = await ensurePlan(c, {
    pricePaise: plan.pricePaise,
    interval: plan.interval,
    name: `P4U ${plan.name}`,
  });

  const now = Date.now();
  const trialDays = (await trialEligible(studio.id)) ? plan.trialDays : 0;
  // A running plan (paid, trial or a P4U grant) is charged when it ends;
  // otherwise after the trial, else the next day (UPI's earliest).
  const paidUntil = current?.currentPeriodEnd?.getTime() ?? 0;
  const firstChargeAt = new Date(
    Math.max(now + (trialDays || 1) * DAY_MS, paidUntil),
  );
  const gatewayId = `p4u_${studio.id.replace(/-/g, "").slice(0, 8)}_${now.toString(36)}${randomBytes(3).toString("hex")}`;
  const base = env.NEXT_PUBLIC_BASE_URL.replace(/\/$/, "");

  const cf = await createUpiSubscription(c, {
    gatewayId,
    planId: cfPlanId,
    name: cashfreePersonName(owner?.name, studio.name),
    phone: phone.replace(/^\+91/, "").slice(-10),
    email: getContactEmail(owner?.email) || "billing@photographers4u.com",
    firstChargeAt,
    returnUrl:
      source === "app"
        ? `${base}/pay/autopay/done`
        : `${base}/studio/billing?autopay=${gatewayId}`,
  });

  const at = new Date();
  await collections.studioSubscription.insertOne({
    _id: newId(),
    studioId: studio.id,
    planId: plan._id,
    plan: {
      name: plan.name,
      pricePaise: plan.pricePaise,
      interval: plan.interval,
      entitlements: plan.entitlements,
    },
    provider: "cashfree",
    status: "pending",
    gatewayId,
    cfSubscriptionId:
      cf.cf_subscription_id != null ? String(cf.cf_subscription_id) : null,
    gatewayStatus: cf.subscription_status || "INITIALIZED",
    mode: c.mode,
    trialDays,
    firstChargeAt,
    activatedAt: null,
    currentPeriodEnd: null,
    pastDueSince: null,
    endedAt: null,
    cancelReason: null,
    startedBy: userId,
    note: null,
    history: [{ at, event: "checkout_started" }],
    createdAt: at,
    updatedAt: at,
  });
  return {
    sessionId: cf.subscription_session_id,
    mode: sdkMode(c.mode),
    gatewayId,
  };
}

/** Back from Cashfree: ask for the status before the webhook arrives. */
export async function refreshCheckout(userId: string, gatewayId: string) {
  const studio = await requireStudio(userId, "billing.manage");
  const sub = await collections.studioSubscription.findOne({
    gatewayId,
    studioId: studio.id,
  });
  if (!sub) throw new NotFoundError("Checkout not found.");
  if (!sub.endedAt) await reconcileSubscription(sub);
  const after = await collections.studioSubscription.findOne({ _id: sub._id });
  return {
    status: after?.status ?? sub.status,
    gatewayStatus: after?.gatewayStatus ?? null,
  };
}

/** Stops UPI Autopay; Pro runs to the end of the trial or paid period. */
export async function cancelPlan(userId: string, reason: string | null) {
  const studio = await requireStudio(userId, "billing.manage");
  const current = await getCurrentSubscription(studio.id);
  if (!current || current.status === "cancelled") {
    throw new BadRequestError("There's no running plan to cancel.");
  }
  if (current.provider === "manual") {
    throw new BadRequestError(
      "This plan was given to you by P4U. Message us to change it.",
    );
  }
  if (current.gatewayId && !ENDED_GATEWAY.has(current.gatewayStatus ?? "")) {
    const status = await cancelUpiSubscription(
      await clientForMode(current.mode),
      current.gatewayId,
    );
    await applyGatewayStatus(
      current.gatewayId,
      ENDED_GATEWAY.has(status.toUpperCase()) ? status : "CANCELLED",
    );
  }
  await collections.studioSubscription.updateOne(
    { _id: current.id },
    { $set: { cancelReason: reason?.trim() || null, updatedAt: new Date() } },
  );
  return { until: current.currentPeriodEnd };
}

// ---------------------------------------------------------------------------
// Cashfree events (webhook, return, reconcile): all safe to repeat
// ---------------------------------------------------------------------------

async function notifyOwner(
  studioId: string,
  type: "plan_activated" | "plan_renewed" | "plan_payment_failed",
  title: string,
  body: string,
) {
  const studio = await collections.studio.findOne(
    { _id: studioId },
    { projection: { ownerId: 1 } },
  );
  if (!studio) return;
  await createNotification({
    userId: studio.ownerId,
    type,
    title,
    body,
    link: "/studio/billing",
  }).catch((error) => console.warn("[billing] notification failed", error));
}

function historyPush(event: string, note?: string | null) {
  return { history: { at: new Date(), event, note: note ?? null } };
}

/**
 * Moves a row to Cashfree's status. Approval starts the trial (or the
 * bridge to the first debit) and replaces the studio's older plan; an end
 * stops renewal but keeps Pro to the end of what was paid.
 * Returns false for subscriptions that aren't P4U's (shared account).
 */
export async function applyGatewayStatus(
  gatewayId: string,
  gatewayStatus: string,
): Promise<boolean> {
  const status = gatewayStatus.toUpperCase();
  const sub = await collections.studioSubscription.findOne({ gatewayId });
  if (!sub) return false;
  if (
    sub.gatewayStatus === status &&
    (status !== "ACTIVE" || sub.activatedAt)
  ) {
    return true;
  }
  const now = new Date();

  if (status === "ACTIVE" && !sub.activatedAt) {
    const trialing = !!sub.firstChargeAt && sub.firstChargeAt > now;
    const claimed = await collections.studioSubscription.updateOne(
      { _id: sub._id, activatedAt: null },
      {
        $set: {
          status: trialing ? "trialing" : "active",
          gatewayStatus: status,
          activatedAt: now,
          currentPeriodEnd: sub.firstChargeAt ?? now,
          updatedAt: now,
        },
        $push: historyPush("approved"),
      },
    );
    if (claimed.modifiedCount === 0) return true;
    await supersedeOlderPlans(sub);
    await notifyOwner(
      sub.studioId,
      "plan_activated",
      `${sub.plan.name} is on`,
      trialing
        ? `Your free trial has started. The first UPI Autopay debit is on ${sub.firstChargeAt?.toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" })}.`
        : "UPI Autopay is set up. Thanks for upgrading.",
    );
    return true;
  }

  if (ON_HOLD_GATEWAY.has(status)) {
    await markPastDue(sub, "Cashfree put the mandate on hold");
    await collections.studioSubscription.updateOne(
      { _id: sub._id },
      { $set: { gatewayStatus: status, updatedAt: now } },
    );
    return true;
  }

  if (ENDED_GATEWAY.has(status) && !sub.endedAt) {
    await collections.studioSubscription.updateOne(
      { _id: sub._id, endedAt: null },
      {
        $set: {
          gatewayStatus: status,
          // Approved before: Pro runs to the end of the period paid for.
          status: sub.activatedAt ? "cancelled" : "abandoned",
          endedAt: now,
          updatedAt: now,
        },
        $push: historyPush("ended", status),
      },
    );
    return true;
  }

  await collections.studioSubscription.updateOne(
    { _id: sub._id },
    { $set: { gatewayStatus: status, updatedAt: now } },
  );
  return true;
}

/** A new approved plan replaces the studio's older running ones. */
async function supersedeOlderPlans(sub: StudioSubscriptionDoc) {
  const older = await collections.studioSubscription
    .find({
      studioId: sub.studioId,
      _id: { $ne: sub._id },
      status: { $in: ["trialing", "active", "past_due", "pending"] },
    })
    .toArray();
  const now = new Date();
  for (const row of older) {
    if (
      row.provider === "cashfree" &&
      row.gatewayId &&
      !ENDED_GATEWAY.has(row.gatewayStatus ?? "")
    ) {
      try {
        await cancelUpiSubscription(
          await clientForMode(row.mode),
          row.gatewayId,
        );
      } catch (error) {
        console.warn("[billing] couldn't stop the old mandate", error);
      }
    }
    await collections.studioSubscription.updateOne(
      { _id: row._id },
      {
        $set: {
          status: row.activatedAt ? "cancelled" : "abandoned",
          currentPeriodEnd: now,
          endedAt: now,
          updatedAt: now,
        },
        $push: historyPush("replaced", sub.plan.name),
      },
    );
  }
}

async function markPastDue(sub: StudioSubscriptionDoc, reason: string) {
  if (sub.status !== "active" && sub.status !== "trialing") return;
  const now = new Date();
  const moved = await collections.studioSubscription.updateOne(
    { _id: sub._id, status: { $in: ["active", "trialing"] } },
    {
      $set: { status: "past_due", pastDueSince: now, updatedAt: now },
      $push: historyPush("payment_failed", reason),
    },
  );
  if (moved.modifiedCount > 0) {
    await notifyOwner(
      sub.studioId,
      "plan_payment_failed",
      "Your plan payment didn't go through",
      `UPI Autopay couldn't debit ${sub.plan.name}. Cashfree will retry; keep money in the account, or set up Autopay again within ${PAST_DUE_GRACE_DAYS} days to keep Pro.`,
    );
  }
}

async function nextReceiptNumber() {
  const row = await collections.platformCounter.findOneAndUpdate(
    { _id: "billing_receipt" },
    { $inc: { seq: 1 } },
    { upsert: true, returnDocument: "after" },
  );
  return row?.seq ?? 1;
}

/** A debit went through: record it and move the renewal date on. */
export async function recordCharge(
  gatewayId: string,
  payment: { cfPaymentId: string; amountPaise: number; paidAt?: Date },
) {
  const sub = await collections.studioSubscription.findOne({ gatewayId });
  if (!sub) return false;
  if (
    await collections.billingPayment.findOne({
      cfPaymentId: payment.cfPaymentId,
    })
  ) {
    return true;
  }
  const paidAt = payment.paidAt ?? new Date();
  const from =
    sub.currentPeriodEnd && sub.currentPeriodEnd > paidAt
      ? sub.currentPeriodEnd
      : paidAt;
  const periodEnd = addInterval(from, sub.plan.interval);
  const now = new Date();
  try {
    await collections.billingPayment.insertOne({
      _id: newId(),
      studioId: sub.studioId,
      subscriptionId: sub._id,
      cfPaymentId: payment.cfPaymentId,
      amountPaise: payment.amountPaise,
      paidAt,
      periodEnd,
      number: await nextReceiptNumber(),
      planName: sub.plan.name,
      createdAt: now,
      updatedAt: now,
    });
  } catch (error) {
    // The webhook and the reconcile raced: the other one recorded it.
    if (isDuplicateKeyError(error)) return true;
    throw error;
  }
  await collections.studioSubscription.updateOne(
    { _id: sub._id },
    {
      $set: {
        // A debit after a cancel (already scheduled) still pays for a period.
        status: sub.endedAt ? "cancelled" : "active",
        currentPeriodEnd: periodEnd,
        pastDueSince: null,
        updatedAt: now,
      },
      $push: historyPush("charged", `₹${payment.amountPaise / 100}`),
    },
  );
  await notifyOwner(
    sub.studioId,
    "plan_renewed",
    `Payment received for ${sub.plan.name}`,
    `₹${(payment.amountPaise / 100).toLocaleString("en-IN")} via UPI Autopay. Your receipt is in Plans & billing.`,
  );
  return true;
}

export async function recordFailedCharge(
  gatewayId: string,
  reason: string | null,
) {
  const sub = await collections.studioSubscription.findOne({ gatewayId });
  if (!sub) return false;
  await markPastDue(sub, reason ?? "UPI Autopay debit failed");
  return true;
}

/**
 * Cashfree subscription webhook. The merchant account is shared with
 * SalonOS, so a webhook is only a nudge, never trusted on its own:
 *  1. the subscription id must be one of OUR rows (p4u_ prefix + in our DB);
 *  2. Cashfree must confirm it (fetched by id with our keys) and that it's
 *     on the P4U plan we created for it (p4u_m_29900...);
 *  3. status and payments are then read from Cashfree, not the payload, so a
 *     SalonOS payment can never be recorded here.
 * Returns false when the event isn't ours (nothing changes).
 */
export async function handleSubscriptionEvent(
  type: string,
  // biome-ignore lint/suspicious/noExplicitAny: Cashfree payload
  data: Record<string, any> | undefined,
): Promise<boolean> {
  if (!data) return false;
  const details = data.subscription_details as
    | Record<string, unknown>
    | undefined;
  const gatewayId = String(
    details?.subscription_id ?? data.subscription_id ?? "",
  );
  if (!gatewayId.startsWith("p4u_")) return false;
  const sub = await collections.studioSubscription.findOne({ gatewayId });
  if (!sub) {
    console.warn("[billing] webhook for an unknown subscription", gatewayId);
    return false;
  }
  const result = await reconcileSubscription(sub);
  if (!result.verified) return false;
  if (type.toUpperCase() === "SUBSCRIPTION_PAYMENT_FAILED" && result.failed) {
    await recordFailedCharge(gatewayId, result.failed.reason);
  }
  return true;
}

/**
 * Pulls one mandate from Cashfree (with the keys it was made with) and
 * applies its real status and payments. Used by webhooks, the return from
 * checkout and the daily reconcile. `verified` is false when Cashfree
 * doesn't know the subscription or it isn't on our plan.
 */
export async function reconcileSubscription(sub: StudioSubscriptionDoc) {
  if (!sub.gatewayId) return { verified: false, charges: 0, failed: null };
  const c = await clientForMode(sub.mode);
  const record = await fetchSubscription(c, sub.gatewayId);
  const expectedPlan = cashfreePlanId(sub.plan.pricePaise, sub.plan.interval);
  const cfPlan = record?.plan_details?.plan_id;
  if (
    !record ||
    record.subscription_id !== sub.gatewayId ||
    (cfPlan && cfPlan !== expectedPlan)
  ) {
    console.warn("[billing] Cashfree didn't confirm subscription", {
      gatewayId: sub.gatewayId,
      found: !!record,
      cfPlan,
      expectedPlan,
    });
    return { verified: false, charges: 0, failed: null };
  }
  await applyGatewayStatus(sub.gatewayId, record.subscription_status);

  const payments = await fetchSubscriptionPayments(c, sub.gatewayId);
  let charges = 0;
  let lastSuccessAt = 0;
  let latestFailure: { at: number; reason: string | null } | null = null;
  for (const p of [...payments].reverse()) {
    const type = String(p.payment_type ?? "").toUpperCase();
    const status = String(p.payment_status ?? "").toUpperCase();
    const id = String(p.cf_payment_id ?? p.payment_id ?? "");
    const at =
      Date.parse(p.payment_initiated_date ?? p.payment_schedule_date ?? "") ||
      0;
    if (type !== "CHARGE" || !id) continue;
    if (status === "FAILED") {
      latestFailure = { at, reason: p.failure_details?.failure_reason ?? null };
      continue;
    }
    if (status !== "SUCCESS") continue;
    lastSuccessAt = Math.max(lastSuccessAt, at);
    const exists = await collections.billingPayment.findOne(
      { cfPaymentId: id },
      { projection: { _id: 1 } },
    );
    if (exists) continue;
    await recordCharge(sub.gatewayId, {
      cfPaymentId: id,
      amountPaise: Math.round(Number(p.payment_amount ?? 0) * 100),
      paidAt: at ? new Date(at) : undefined,
    });
    charges += 1;
  }
  // A failure counts only if no debit went through after it.
  const failed =
    latestFailure && latestFailure.at >= lastSuccessAt ? latestFailure : null;
  return { verified: true, charges, failed };
}

/** Daily: catch missed webhooks, close abandoned checkouts, expire grants. */
export async function runBillingReconcile() {
  const now = Date.now();
  const rows = await collections.studioSubscription
    .find({
      provider: "cashfree",
      $or: [
        { status: { $in: ["trialing", "active", "past_due"] } },
        { status: "pending", createdAt: { $gt: new Date(now - 3 * DAY_MS) } },
      ],
    })
    .toArray();
  let checked = 0;
  let charges = 0;
  let errors = 0;
  for (const row of rows) {
    try {
      const result = await reconcileSubscription(row);
      charges += result.charges;
      if (result.failed) {
        await recordFailedCharge(row.gatewayId as string, result.failed.reason);
      }
      checked += 1;
    } catch (error) {
      errors += 1;
      console.warn("[billing] reconcile failed", row.gatewayId, error);
    }
  }
  const abandoned = await collections.studioSubscription.updateMany(
    { status: "pending", createdAt: { $lte: new Date(now - 3 * DAY_MS) } },
    {
      $set: { status: "abandoned", endedAt: new Date(), updatedAt: new Date() },
    },
  );
  const expired = await collections.studioSubscription.updateMany(
    {
      $or: [{ status: "cancelled" }, { provider: "manual", status: "active" }],
      currentPeriodEnd: { $lt: new Date(now) },
    },
    { $set: { status: "expired", updatedAt: new Date() } },
  );
  return {
    checked,
    charges,
    errors,
    abandoned: abandoned.modifiedCount,
    expired: expired.modifiedCount,
  };
}

// ---------------------------------------------------------------------------
// Admin: subscribers, MRR, grants
// ---------------------------------------------------------------------------

export async function getAdminBillingOverview() {
  const [plans, rows] = await Promise.all([
    listPlans(),
    collections.studioSubscription
      .find({ status: { $in: [...LIVE, "pending"] } })
      .sort({ createdAt: -1 })
      .limit(1000)
      .toArray(),
  ]);
  const now = Date.now();
  const live = rows.filter((r) => hasAccess(r, now));
  const studios = await collections.studio
    .find(
      { _id: { $in: [...new Set(live.map((r) => r.studioId))] } },
      { projection: { name: 1, phone: 1, ownerId: 1 } },
    )
    .toArray();
  const studioById = new Map(studios.map((s) => [s._id, s]));
  // MRR: renewing paid rows only (not trials, grants or cancelled), yearly /12.
  const mrrPaise = live
    .filter(
      (r) =>
        r.provider === "cashfree" &&
        (r.status === "active" || r.status === "past_due"),
    )
    .reduce(
      (sum, r) =>
        sum +
        (r.plan.interval === "year"
          ? Math.round(r.plan.pricePaise / 12)
          : r.plan.pricePaise),
      0,
    );
  const countsByPlan = new Map<string, number>();
  for (const r of live) {
    countsByPlan.set(r.planId, (countsByPlan.get(r.planId) ?? 0) + 1);
  }
  return {
    plans: plans.map((p) => ({
      ...p,
      subscribers: countsByPlan.get(p.id) ?? 0,
    })),
    mrrPaise,
    subscribers: live.map((r) => ({
      ...toRecord(r),
      studioName: studioById.get(r.studioId)?.name ?? "—",
      studioPhone: studioById.get(r.studioId)?.phone ?? null,
    })),
    trialing: live.filter((r) => r.status === "trialing").length,
    pastDue: live.filter((r) => r.status === "past_due").length,
  };
}

async function findStudioForComp(owner: string) {
  const phone = normalizePhoneNumber(owner);
  if (phone) {
    const user = await collections.user.findOne(
      { phoneNumber: phone },
      { projection: { _id: 1 } },
    );
    const studio = user
      ? await collections.studio.findOne({ ownerId: user._id })
      : await collections.studio.findOne({ phone });
    if (studio) return studio;
  }
  const photographer = await collections.photographer.findOne(
    { slug: owner.trim().toLowerCase() },
    { projection: { userId: 1 } },
  );
  return photographer
    ? collections.studio.findOne({ ownerId: photographer.userId })
    : null;
}

/** Gives a studio a plan for free (partners, support, launch offers). */
export async function compPlan(adminId: string, input: CompInput) {
  const [studio, plan] = await Promise.all([
    findStudioForComp(input.owner),
    collections.platformPlan.findOne({ _id: input.planId }),
  ]);
  if (!studio) {
    throw new NotFoundError(
      "No studio found for that WhatsApp number or profile link.",
    );
  }
  if (!plan) throw new NotFoundError("Plan not found.");
  const now = new Date();
  const doc: StudioSubscriptionDoc = {
    _id: newId(),
    studioId: studio._id,
    planId: plan._id,
    plan: {
      name: plan.name,
      pricePaise: plan.pricePaise,
      interval: plan.interval,
      entitlements: plan.entitlements,
    },
    provider: "manual",
    status: "active",
    gatewayId: null,
    cfSubscriptionId: null,
    gatewayStatus: null,
    mode: null,
    trialDays: 0,
    firstChargeAt: null,
    activatedAt: now,
    currentPeriodEnd: addInterval(now, "month", input.months),
    pastDueSince: null,
    endedAt: null,
    cancelReason: null,
    startedBy: adminId,
    note: input.note || null,
    history: [{ at: now, event: "granted", note: input.note || null }],
    createdAt: now,
    updatedAt: now,
  };
  await collections.studioSubscription.insertOne(doc);
  await notifyOwner(
    studio._id,
    "plan_activated",
    `P4U gave you ${plan.name}`,
    `Free until ${doc.currentPeriodEnd?.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" })}. Enjoy!`,
  );
  return { studioName: studio.name, until: doc.currentPeriodEnd };
}

export async function endComp(subscriptionId: string) {
  const now = new Date();
  const result = await collections.studioSubscription.updateOne(
    { _id: subscriptionId, provider: "manual", status: "active" },
    {
      $set: {
        status: "expired",
        currentPeriodEnd: now,
        endedAt: now,
        updatedAt: now,
      },
      $push: historyPush("revoked"),
    },
  );
  if (result.modifiedCount === 0) throw new NotFoundError("Grant not found.");
}

// ---------------------------------------------------------------------------
// Receipts
// ---------------------------------------------------------------------------

export async function getReceipt(userId: string, paymentId: string) {
  const studio = await requireStudio(userId, "billing.manage");
  const payment = await collections.billingPayment.findOne({
    _id: paymentId,
    studioId: studio.id,
  });
  if (!payment) throw new NotFoundError("Receipt not found.");
  const owner = await collections.user.findOne(
    { _id: studio.ownerId },
    { projection: { name: 1, email: 1 } },
  );
  return {
    payment: toRecord(payment),
    studio: {
      name: studio.name,
      city: studio.city ?? null,
      phone: studio.phone ?? null,
      gstNumber: studio.invoiceSettings?.gstNumber ?? null,
      ownerName: owner?.name ?? null,
      ownerEmail: getContactEmail(owner?.email) || null,
    },
    seller: {
      name: env.P4U_BILLING_NAME,
      address: env.P4U_BILLING_ADDRESS ?? null,
      gstin: env.P4U_GSTIN ?? null,
    },
  };
}
export type BillingReceipt = Awaited<ReturnType<typeof getReceipt>>;

// ---------------------------------------------------------------------------
// Admin: live from Cashfree (transactions + debit calendar)
// ---------------------------------------------------------------------------

export type CashfreeLedgerPayment = {
  id: string;
  gatewayId: string;
  studioId: string;
  studioName: string;
  planName: string;
  /** AUTH (the ₹1 approval) or CHARGE (a debit). */
  type: string;
  status: string;
  amountPaise: number;
  scheduledFor: string | null;
  initiatedAt: string | null;
  failureReason: string | null;
  mode: string | null;
};

export type CashfreeUpcomingDebit = {
  gatewayId: string;
  studioId: string;
  studioName: string;
  planName: string;
  amountPaise: number;
  /** YYYY-MM-DD, IST. */
  date: string;
  /** Cashfree's own next date, or projected from it by the plan interval. */
  projected: boolean;
};

async function mapLimit<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>,
) {
  const out: R[] = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const index = next++;
        out[index] = await fn(items[index]);
      }
    }),
  );
  return out;
}

/**
 * Every P4U mandate's payments and next debit, read straight from Cashfree
 * (not our copy), for Admin -> Billing. One call pair per mandate, five at
 * a time, newest 200 mandates.
 */
export async function fetchCashfreeLedger() {
  const rows = await collections.studioSubscription
    .find({
      provider: "cashfree",
      gatewayId: { $type: "string" },
      status: { $ne: "abandoned" },
    })
    .sort({ createdAt: -1 })
    .limit(200)
    .toArray();
  const studios = await collections.studio
    .find(
      { _id: { $in: [...new Set(rows.map((r) => r.studioId))] } },
      { projection: { name: 1 } },
    )
    .toArray();
  const nameById = new Map(studios.map((s) => [s._id, s.name]));
  const errors: string[] = [];

  const results = await mapLimit(rows, 5, async (row) => {
    const gatewayId = row.gatewayId as string;
    try {
      const c = await clientForMode(row.mode);
      const [record, payments] = await Promise.all([
        fetchSubscription(c, gatewayId),
        fetchSubscriptionPayments(c, gatewayId),
      ]);
      return { row, record, payments };
    } catch {
      errors.push(gatewayId);
      return { row, record: null, payments: [] };
    }
  });

  const payments: CashfreeLedgerPayment[] = [];
  const upcoming: Omit<CashfreeUpcomingDebit, "projected">[] = [];
  for (const { row, record, payments: list } of results) {
    const base = {
      gatewayId: row.gatewayId as string,
      studioId: row.studioId,
      studioName: nameById.get(row.studioId) ?? "—",
      planName: row.plan.name,
    };
    for (const p of list) {
      payments.push({
        ...base,
        id: String(p.cf_payment_id ?? p.payment_id ?? ""),
        type: String(p.payment_type ?? "").toUpperCase(),
        status: String(p.payment_status ?? "").toUpperCase(),
        amountPaise: Math.round(Number(p.payment_amount ?? 0) * 100),
        scheduledFor: p.payment_schedule_date ?? null,
        initiatedAt: p.payment_initiated_date ?? null,
        failureReason: p.failure_details?.failure_reason ?? null,
        mode: row.mode,
      });
    }
    const live =
      record &&
      !ENDED_GATEWAY.has(String(record.subscription_status).toUpperCase());
    if (live && record.next_schedule_date) {
      upcoming.push({
        ...base,
        amountPaise: row.plan.pricePaise,
        date: istDateKey(record.next_schedule_date),
        interval: row.plan.interval,
      } as Omit<CashfreeUpcomingDebit, "projected"> & {
        interval: PlanInterval;
      });
    }
  }
  const when = (p: CashfreeLedgerPayment) =>
    Date.parse(p.initiatedAt ?? p.scheduledFor ?? "") || 0;
  payments.sort((a, b) => when(b) - when(a));
  return {
    payments,
    upcoming: upcoming as (Omit<CashfreeUpcomingDebit, "projected"> & {
      interval: PlanInterval;
    })[],
    mandates: rows.length,
    errors,
  };
}

function istDateKey(value: string | Date) {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value).slice(0, 10);
  return new Date(d.getTime() + 5.5 * 3_600_000).toISOString().slice(0, 10);
}

/**
 * Month view of debits: what Cashfree charged (or failed) on each day, plus
 * the debits still to come: Cashfree's next date and later cycles
 * projected from it.
 */
export async function getBillingCalendar(month: string) {
  const ledger = await fetchCashfreeLedger();
  const [y, m] = month.split("-").map(Number);
  const start = `${month}-01`;
  const end = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
  const inMonth = (key: string) => key >= start && key < end;

  const days = new Map<
    string,
    { payments: CashfreeLedgerPayment[]; upcoming: CashfreeUpcomingDebit[] }
  >();
  const day = (key: string) => {
    let entry = days.get(key);
    if (!entry) {
      entry = { payments: [], upcoming: [] };
      days.set(key, entry);
    }
    return entry;
  };
  for (const p of ledger.payments) {
    if (p.type !== "CHARGE") continue;
    const key = istDateKey(p.initiatedAt ?? p.scheduledFor ?? "");
    if (inMonth(key)) day(key).payments.push(p);
  }
  for (const u of ledger.upcoming) {
    let at = new Date(`${u.date}T00:00:00Z`);
    for (let i = 0; i < 24; i += 1) {
      const key = at.toISOString().slice(0, 10);
      if (key >= end) break;
      if (inMonth(key)) {
        const { interval: _interval, ...rest } = u;
        day(key).upcoming.push({ ...rest, date: key, projected: i > 0 });
      }
      at = addInterval(at, u.interval);
    }
  }
  const sum = (list: { amountPaise: number }[]) =>
    list.reduce((total, x) => total + x.amountPaise, 0);
  const all = [...days.values()];
  return {
    month,
    days: Object.fromEntries(days),
    totals: {
      collectedPaise: sum(
        all.flatMap((d) => d.payments.filter((p) => p.status === "SUCCESS")),
      ),
      failed: all
        .flatMap((d) => d.payments)
        .filter((p) => p.status === "FAILED").length,
      expectedPaise: sum(all.flatMap((d) => d.upcoming)),
    },
    errors: ledger.errors,
  };
}

/** The "Pro" badge on a public profile (verifiedBadge entitlement). */
export async function hasProBadge(photographerId: string) {
  const photographer = await collections.photographer.findOne(
    { _id: photographerId },
    { projection: { userId: 1 } },
  );
  if (!photographer?.userId) return false;
  const studio = await collections.studio.findOne(
    { ownerId: photographer.userId },
    { projection: { _id: 1 } },
  );
  return studio ? (await getEntitlements(studio._id)).verifiedBadge : false;
}
