import "server-only";

import {
  type BillingPaymentDoc,
  type StudioSubscriptionDoc,
  studioBillingDal,
} from "@/server/db/dal/studio-billing";

/** Statuses that mean the studio is paying (or about to be charged). */
const PAYING_STATUSES = new Set(["active"]);
const TRIAL_STATUSES = new Set(["trialing", "trial"]);
const AT_RISK_STATUSES = new Set(["past_due", "on_hold", "halted"]);
const ENDED_STATUSES = new Set([
  "cancelled",
  "canceled",
  "ended",
  "expired",
  "completed",
]);

export type SubscriptionStatusGroup =
  | "paying"
  | "trial"
  | "at_risk"
  | "ended"
  | "other";

export function subscriptionStatusGroup(
  status: string,
): SubscriptionStatusGroup {
  const value = status.toLowerCase();
  if (PAYING_STATUSES.has(value)) return "paying";
  if (TRIAL_STATUSES.has(value)) return "trial";
  if (AT_RISK_STATUSES.has(value)) return "at_risk";
  if (ENDED_STATUSES.has(value)) return "ended";
  return "other";
}

function paymentAmountPaise(payment: BillingPaymentDoc) {
  if (typeof payment.amountPaise === "number") return payment.amountPaise;
  if (typeof payment.amount === "number")
    return Math.round(payment.amount * 100);
  return 0;
}

function isSuccessfulPayment(payment: BillingPaymentDoc) {
  if (!payment.paidAt) return false;
  return !/fail|declin|cancel|refund|pending/i.test(payment.status ?? "");
}

/** Monthly value of a plan price, so yearly plans add up with monthly ones. */
function monthlyPaise(pricePaise: number, interval: string | undefined) {
  return interval === "year" ? pricePaise / 12 : pricePaise;
}

export type SubscriptionTimelineItem = {
  at: Date;
  kind: "event" | "payment";
  title: string;
  detail: string | null;
  tone: "default" | "success" | "danger";
};

function humanise(value: string) {
  const text = value.replaceAll("_", " ").toLowerCase();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function buildTimeline(
  subscription: StudioSubscriptionDoc,
  payments: BillingPaymentDoc[],
): SubscriptionTimelineItem[] {
  const items: SubscriptionTimelineItem[] = (subscription.history ?? [])
    .filter((entry) => entry?.at)
    .map((entry) => ({
      at: new Date(entry.at),
      kind: "event",
      title: humanise(entry.event ?? "update"),
      detail: entry.note ?? null,
      tone: /cancel|fail|halt|past_due|expire/i.test(entry.event ?? "")
        ? "danger"
        : "default",
    }));

  for (const payment of payments) {
    const at = payment.paidAt ?? payment.createdAt;
    if (!at) continue;
    const ok = isSuccessfulPayment(payment);
    items.push({
      at: new Date(at),
      kind: "payment",
      title: ok
        ? "Payment received"
        : `Payment ${humanise(payment.status ?? "attempt").toLowerCase()}`,
      detail:
        [
          payment.method ? humanise(payment.method) : null,
          payment.cfPaymentId ? `Cashfree #${payment.cfPaymentId}` : null,
          payment.failureReason ?? null,
        ]
          .filter(Boolean)
          .join(" · ") || null,
      tone: ok ? "success" : "danger",
    });
  }

  return items.sort((a, b) => a.at.getTime() - b.at.getTime());
}

export async function getAdminStudioSubscriptions() {
  const [plans, subscriptions, payments, events] = await Promise.all([
    studioBillingDal.listPlans(),
    studioBillingDal.listSubscriptions(),
    studioBillingDal.listPayments(),
    studioBillingDal.listRecentEvents(),
  ]);

  const studioIds = [
    ...new Set(
      [
        ...subscriptions.map((row) => row.studioId),
        ...payments.map((row) => row.studioId),
      ].filter((id): id is string => Boolean(id)),
    ),
  ];
  const studios = await studioBillingDal.listStudios(studioIds);
  const studioById = new Map(studios.map((studio) => [studio._id, studio]));

  const userIds = [
    ...new Set(
      [
        ...studios.map((studio) => studio.ownerId),
        ...subscriptions.map((row) => row.startedBy),
      ].filter((id): id is string => Boolean(id)),
    ),
  ];
  const users = await studioBillingDal.listUsers(userIds);
  const userById = new Map(users.map((user) => [user._id, user]));
  const planById = new Map(plans.map((plan) => [plan._id, plan]));

  // A payment belongs to its subscription; older rows without one go to the
  // studio's most recent subscription.
  const latestSubscriptionByStudio = new Map<string, string>();
  for (const subscription of subscriptions) {
    if (!latestSubscriptionByStudio.has(subscription.studioId)) {
      latestSubscriptionByStudio.set(subscription.studioId, subscription._id);
    }
  }
  const paymentsBySubscription = new Map<string, BillingPaymentDoc[]>();
  for (const payment of payments) {
    const subscriptionId =
      payment.subscriptionId ??
      (payment.studioId
        ? latestSubscriptionByStudio.get(payment.studioId)
        : undefined);
    if (!subscriptionId) continue;
    const list = paymentsBySubscription.get(subscriptionId) ?? [];
    list.push(payment);
    paymentsBySubscription.set(subscriptionId, list);
  }

  const rows = subscriptions.map((subscription) => {
    const studio = studioById.get(subscription.studioId);
    const owner = studio?.ownerId ? userById.get(studio.ownerId) : undefined;
    const startedBy = subscription.startedBy
      ? userById.get(subscription.startedBy)
      : undefined;
    const plan = subscription.planId
      ? planById.get(subscription.planId)
      : undefined;
    const subscriptionPayments =
      paymentsBySubscription.get(subscription._id) ?? [];
    const successful = subscriptionPayments.filter(isSuccessfulPayment);

    return {
      id: subscription._id,
      studioId: subscription.studioId,
      studioName: studio?.name ?? "Deleted studio",
      studioCity: studio?.city ?? null,
      studioKind: studio?.kind ?? null,
      ownerName: owner?.name ?? null,
      ownerEmail: owner?.email ?? null,
      startedByName:
        startedBy && startedBy._id !== studio?.ownerId ? startedBy.name : null,
      planId: subscription.planId ?? null,
      planName: subscription.plan?.name ?? plan?.name ?? "Unknown plan",
      pricePaise: subscription.plan?.pricePaise ?? plan?.pricePaise ?? 0,
      interval: subscription.plan?.interval ?? plan?.interval ?? "month",
      status: subscription.status,
      statusGroup: subscriptionStatusGroup(subscription.status),
      gatewayStatus: subscription.gatewayStatus ?? null,
      provider: subscription.provider ?? null,
      gatewaySubscriptionId:
        subscription.cfSubscriptionId ?? subscription.gatewayId ?? null,
      isLive: subscription.mode !== "test",
      trialDays: subscription.trialDays ?? null,
      startedAt: subscription.createdAt,
      activatedAt: subscription.activatedAt ?? null,
      firstChargeAt: subscription.firstChargeAt ?? null,
      currentPeriodEnd: subscription.currentPeriodEnd ?? null,
      pastDueSince: subscription.pastDueSince ?? null,
      endedAt: subscription.endedAt ?? null,
      cancelReason: subscription.cancelReason ?? null,
      note: subscription.note ?? null,
      paymentsCount: successful.length,
      paidPaise: successful.reduce(
        (sum, payment) => sum + paymentAmountPaise(payment),
        0,
      ),
      lastPaidAt: successful[0]?.paidAt ?? null,
      failedPayments: subscriptionPayments.length - successful.length,
      timeline: buildTimeline(subscription, subscriptionPayments),
    };
  });

  const live = rows.filter((row) => row.isLive);
  const countGroup = (group: SubscriptionStatusGroup) =>
    live.filter((row) => row.statusGroup === group).length;
  const rowById = new Map(rows.map((row) => [row.id, row]));
  const livePayments = payments.filter((payment) => {
    const subscriptionId =
      payment.subscriptionId ??
      latestSubscriptionByStudio.get(payment.studioId ?? "");
    return subscriptionId
      ? rowById.get(subscriptionId)?.isLive !== false
      : true;
  });
  const collected = livePayments.filter(isSuccessfulPayment);

  const paymentRows = payments.map((payment) => {
    const studio = payment.studioId
      ? studioById.get(payment.studioId)
      : undefined;
    return {
      id: payment._id,
      studioName: studio?.name ?? "Unknown studio",
      amountPaise: paymentAmountPaise(payment),
      status: payment.status ?? (payment.paidAt ? "paid" : "unknown"),
      successful: isSuccessfulPayment(payment),
      method: payment.method ?? null,
      cfPaymentId: payment.cfPaymentId ?? null,
      at: payment.paidAt ?? payment.createdAt ?? null,
    };
  });

  const planRows = plans.map((plan) => {
    const subscribers = live.filter(
      (row) =>
        row.planId === plan._id &&
        (row.statusGroup === "paying" ||
          row.statusGroup === "trial" ||
          row.statusGroup === "at_risk"),
    );
    return {
      id: plan._id,
      name: plan.name,
      slug: plan.slug,
      pricePaise: plan.pricePaise,
      interval: plan.interval,
      trialDays: plan.trialDays ?? 0,
      isActive: plan.isActive !== false,
      paying: subscribers.filter((row) => row.statusGroup === "paying").length,
      trialing: subscribers.filter((row) => row.statusGroup === "trial").length,
    };
  });

  const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const eventRows = events.map((event) => ({
    id: event._id,
    type: event.type ?? "UNKNOWN",
    gatewayId: event.gatewayId ?? null,
    signatureValid: event.signatureValid === true,
    receivedAt: event.receivedAt,
    processedAt: event.processedAt ?? null,
    error: event.error ?? null,
  }));

  return {
    stats: {
      paying: countGroup("paying"),
      trialing: countGroup("trial"),
      atRisk: countGroup("at_risk"),
      ended: countGroup("ended"),
      studiosEver: new Set(live.map((row) => row.studioId)).size,
      mrrPaise: live
        .filter((row) => row.statusGroup === "paying")
        .reduce(
          (sum, row) => sum + monthlyPaise(row.pricePaise, row.interval),
          0,
        ),
      trialMrrPaise: live
        .filter((row) => row.statusGroup === "trial")
        .reduce(
          (sum, row) => sum + monthlyPaise(row.pricePaise, row.interval),
          0,
        ),
      collectedPaise: collected.reduce(
        (sum, payment) => sum + paymentAmountPaise(payment),
        0,
      ),
      paymentsCount: collected.length,
      testSubscriptions: rows.length - live.length,
    },
    plans: planRows,
    subscriptions: rows,
    payments: paymentRows,
    events: eventRows,
    webhookFailuresThisWeek: eventRows.filter(
      (event) =>
        event.receivedAt.getTime() >= weekAgo &&
        (!event.signatureValid || event.error),
    ).length,
  };
}

export type AdminStudioSubscriptions = Awaited<
  ReturnType<typeof getAdminStudioSubscriptions>
>;
export type AdminSubscriptionRow =
  AdminStudioSubscriptions["subscriptions"][number];
