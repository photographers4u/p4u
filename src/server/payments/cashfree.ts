import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";
import type { PlanInterval } from "@/lib/plans";
import { collections } from "@/server/db";
import { BadRequestError } from "@/server/db/helpers/errors";
import { getSecret } from "@/server/gcp/secrets";

/**
 * Cashfree Subscriptions (UPI Autopay), ported from SalonOS. One PERIODIC
 * plan per price and interval; Cashfree sends the pre-debit notice and
 * debits every cycle itself (with its own retries), so P4U never raises
 * charges. A trial is a mandate whose first charge is days away.
 */

export type CashfreeMode = "test" | "live";
export const CASHFREE_API_VERSION = "2025-01-01";

export type CashfreeClient = {
  mode: CashfreeMode;
  base: string;
  clientId: string;
  secret: string;
};

/**
 * Keys for a mode: from GCP Secret Manager (GCP_SECRETS_PROJECT, shared with
 * SalonOS), else the CASHFREE_* env vars as a fallback.
 */
export async function cashfreeKeys(mode: CashfreeMode) {
  const suffix = mode === "live" ? "LIVE" : "TEST";
  const prefix = env.CASHFREE_SECRET_PREFIX;
  const [fromSmId, fromSmSecret] = await Promise.all([
    getSecret(`${prefix}CASHFREE_CLIENT_ID_${suffix}`),
    getSecret(`${prefix}CASHFREE_SECRET_${suffix}`),
  ]);
  const clientId =
    fromSmId ||
    (mode === "live" ? env.CASHFREE_CLIENT_ID_LIVE : env.CASHFREE_CLIENT_ID);
  const secret =
    fromSmSecret ||
    (mode === "live" ? env.CASHFREE_SECRET_LIVE : env.CASHFREE_SECRET);
  return clientId && secret ? { clientId, secret } : null;
}

export const cashfreeBase = (mode: CashfreeMode) =>
  mode === "live"
    ? "https://api.cashfree.com/pg"
    : "https://sandbox.cashfree.com/pg";

export class PaymentsUnavailableError extends BadRequestError {}

const MODE_KEY = "cashfreeMode";
const MODE_TTL_MS = 30_000;
let modeCache: { at: number; mode: CashfreeMode } | null = null;

/**
 * The mode new checkouts use: set by an admin on Admin -> Plans & billing
 * (stored in platform_setting), else CASHFREE_ENV. Cached 30 s per
 * instance; saving clears this instance's cache.
 */
export async function cashfreeMode(): Promise<CashfreeMode> {
  if (modeCache && Date.now() - modeCache.at < MODE_TTL_MS)
    return modeCache.mode;
  try {
    const row = await collections.platformSetting.findOne({ _id: MODE_KEY });
    const mode: CashfreeMode =
      row?.value === "live" || row?.value === "test"
        ? row.value
        : env.CASHFREE_ENV;
    modeCache = { at: Date.now(), mode };
    return mode;
  } catch (error) {
    console.warn("[cashfree] mode not read; using last known", error);
    return modeCache?.mode ?? env.CASHFREE_ENV;
  }
}

export async function setCashfreeMode(mode: CashfreeMode, adminId: string) {
  if (!(await cashfreeKeys(mode))) {
    throw new BadRequestError(
      `No ${mode} Cashfree keys are set on the server.`,
    );
  }
  await collections.platformSetting.updateOne(
    { _id: MODE_KEY },
    { $set: { value: mode, updatedBy: adminId, updatedAt: new Date() } },
    { upsert: true },
  );
  modeCache = { at: Date.now(), mode };
}

/** Keys for the mode payments run in now. */
export async function cashfreeClient(): Promise<CashfreeClient> {
  return await clientForMode(await cashfreeMode());
}

/**
 * Checks a key set without moving money: fetching an order that doesn't
 * exist answers 404 with good keys and 401 with bad ones.
 */
export async function testCashfreeKeys(mode: CashfreeMode) {
  const keys = await cashfreeKeys(mode);
  if (!keys) return { ok: false, message: `No ${mode} keys on the server` };
  try {
    const res = await fetch(
      `${cashfreeBase(mode)}/orders/p4u_key_check_${Date.now()}`,
      {
        headers: {
          "x-client-id": keys.clientId,
          "x-client-secret": keys.secret,
          "x-api-version": CASHFREE_API_VERSION,
        },
        signal: AbortSignal.timeout(8_000),
      },
    );
    if (res.status === 404)
      return { ok: true, message: "Keys accepted by Cashfree" };
    const body = (await res.json().catch(() => ({}))) as { message?: string };
    return {
      ok: false,
      message: body.message ?? `Cashfree answered ${res.status}`,
    };
  } catch (error) {
    return { ok: false, message: (error as Error).message };
  }
}

/** Keys a mandate was created with (CASHFREE_ENV may have moved since). */
export async function clientForMode(
  mode: string | null | undefined,
): Promise<CashfreeClient> {
  const m: CashfreeMode = mode === "live" ? "live" : "test";
  const keys = await cashfreeKeys(m);
  if (!keys) {
    throw new PaymentsUnavailableError(
      "Payments are not set up yet. Please try again later.",
    );
  }
  return { mode: m, base: cashfreeBase(m), ...keys };
}

export const cashfreeConfigured = async () =>
  Boolean(await cashfreeKeys(await cashfreeMode()));

/** Checkout mode name for the Cashfree JS SDK. */
export const sdkMode = (m: CashfreeMode) =>
  m === "live" ? "production" : "sandbox";

async function call<T>(
  c: CashfreeClient,
  method: "GET" | "POST",
  path: string,
  body?: unknown,
): Promise<{ status: number; json: T & { message?: string } }> {
  const res = await fetch(`${c.base}${path}`, {
    method,
    headers: {
      "x-client-id": c.clientId,
      "x-client-secret": c.secret,
      "x-api-version": CASHFREE_API_VERSION,
      "content-type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  const json = (await res.json().catch(() => ({}))) as T & {
    message?: string;
  };
  return { status: res.status, json };
}

function fail(what: string, status: number, message?: string): never {
  console.warn(`[cashfree] ${what} failed`, status, message);
  throw new PaymentsUnavailableError(
    `Payments could not ${what} right now. Please try again in a minute.`,
  );
}

export type CfSubscription = {
  subscription_id: string;
  cf_subscription_id?: string | number | null;
  subscription_status: string;
  subscription_session_id?: string | null;
  next_schedule_date?: string | null;
  plan_details?: { plan_id?: string | null } | null;
};

/** Cashfree plan id for a price, e.g. p4u_m_29900. Prefixed so it never
 * collides with SalonOS plans on the shared merchant account. */
export const cashfreePlanId = (paise: number, interval: PlanInterval) =>
  `p4u_${interval === "year" ? "y" : "m"}_${paise}`;

const knownPlans = new Set<string>();

export async function ensurePlan(
  c: CashfreeClient,
  input: { pricePaise: number; interval: PlanInterval; name: string },
): Promise<string> {
  const id = cashfreePlanId(input.pricePaise, input.interval);
  const key = `${c.mode}:${id}`;
  if (knownPlans.has(key)) return id;
  const found = await call(c, "GET", `/plans/${id}`);
  if (found.status !== 200) {
    const rupees = input.pricePaise / 100;
    const made = await call(c, "POST", "/plans", {
      plan_id: id,
      // Cashfree allows letters, digits and spaces in plan names.
      plan_name: input.name
        .replace(/[^A-Za-z0-9 ]+/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 40),
      plan_type: "PERIODIC",
      plan_currency: "INR",
      plan_recurring_amount: rupees,
      // Headroom so a later price change doesn't need a new mandate.
      plan_max_amount: Math.max(rupees * 2, 999),
      plan_intervals: 1,
      plan_interval_type: input.interval === "year" ? "YEAR" : "MONTH",
      plan_note: `Rs ${rupees} a ${input.interval}`,
    });
    if (
      made.status !== 200 &&
      !/already exists/i.test(made.json.message ?? "")
    ) {
      fail("set up the plan", made.status, made.json.message);
    }
  }
  knownPlans.add(key);
  return id;
}

/** IST ISO time Cashfree accepts, e.g. 2026-12-03T10:00:00+05:30. */
export function istIso(d: Date): string {
  const ist = new Date(d.getTime() + 5.5 * 3_600_000);
  return `${ist.toISOString().slice(0, 19)}+05:30`;
}

/**
 * Cashfree rejects anything that isn't a person's name ("should be a person
 * name"): keep letters, spaces, dots and apostrophes, and drop words with
 * digits (e.g. "Work Photographers4u+Vedantk" -> "Work Vedantk").
 */
export function cashfreePersonName(
  ...candidates: (string | null | undefined)[]
) {
  for (const candidate of candidates) {
    const name = (candidate ?? "")
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .split(/[\s+_@,/&|-]+/)
      .filter((word) => word && !/\d/.test(word))
      .map((word) => word.replace(/[^A-Za-z.']/g, ""))
      .filter((word) => /[A-Za-z]/.test(word))
      .join(" ")
      .trim()
      .slice(0, 100);
    if (name.replace(/[^A-Za-z]/g, "").length >= 2) return name;
  }
  return "Studio Owner";
}

export async function createUpiSubscription(
  c: CashfreeClient,
  input: {
    gatewayId: string;
    planId: string;
    name: string;
    phone: string;
    email: string;
    firstChargeAt: Date;
    returnUrl: string;
  },
) {
  const r = await call<CfSubscription>(c, "POST", "/subscriptions", {
    subscription_id: input.gatewayId,
    customer_details: {
      customer_name: input.name,
      customer_email: input.email,
      customer_phone: input.phone,
    },
    plan_details: { plan_id: input.planId },
    // UPI asks for a ₹1 approval, refunded straight away.
    authorization_details: {
      authorization_amount: 1,
      authorization_amount_refund: true,
      payment_methods: ["upi"],
    },
    subscription_first_charge_time: istIso(input.firstChargeAt),
    subscription_expiry_time: istIso(
      new Date(input.firstChargeAt.getTime() + 10 * 365 * 86_400_000),
    ),
    subscription_meta: { return_url: input.returnUrl },
  });
  if (r.status !== 200 || !r.json.subscription_session_id) {
    fail("start the UPI Autopay setup", r.status, r.json.message);
  }
  return r.json as CfSubscription & { subscription_session_id: string };
}

export async function fetchSubscription(
  c: CashfreeClient,
  gatewayId: string,
): Promise<CfSubscription | null> {
  const r = await call<CfSubscription>(
    c,
    "GET",
    `/subscriptions/${encodeURIComponent(gatewayId)}`,
  );
  if (r.status === 404) return null;
  if (r.status !== 200) {
    fail("check the UPI Autopay status", r.status, r.json.message);
  }
  return r.json;
}

/** Stops the mandate: no more debits. */
export async function cancelUpiSubscription(
  c: CashfreeClient,
  gatewayId: string,
): Promise<string> {
  const r = await call<CfSubscription>(
    c,
    "POST",
    `/subscriptions/${encodeURIComponent(gatewayId)}/manage`,
    { subscription_id: gatewayId, action: "CANCEL" },
  );
  if (r.status !== 200) fail("stop UPI Autopay", r.status, r.json.message);
  return r.json.subscription_status || "CANCELLED";
}

/** One payment: the ₹1 approval (AUTH) or a debit (CHARGE). */
export type CfSubscriptionPayment = {
  payment_id?: string | null;
  cf_payment_id?: string | number | null;
  payment_type?: string | null;
  payment_status?: string | null;
  payment_amount?: number | null;
  payment_schedule_date?: string | null;
  payment_initiated_date?: string | null;
  failure_details?: { failure_reason?: string | null } | null;
};

/** Every payment Cashfree holds for a subscription, newest first. */
export async function fetchSubscriptionPayments(
  c: CashfreeClient,
  gatewayId: string,
): Promise<CfSubscriptionPayment[]> {
  const r = await call<
    CfSubscriptionPayment[] | { data?: CfSubscriptionPayment[] } | null
  >(c, "GET", `/subscriptions/${encodeURIComponent(gatewayId)}/payments`);
  if (r.status === 404) return [];
  if (r.status !== 200) {
    fail(
      "read the subscription payments",
      r.status,
      (r.json as { message?: string } | null)?.message,
    );
  }
  // A set-up nobody approved answers with an empty body (null).
  const list = Array.isArray(r.json) ? r.json : (r.json?.data ?? []);
  const when = (p: CfSubscriptionPayment) =>
    Date.parse(p.payment_initiated_date ?? p.payment_schedule_date ?? "") || 0;
  return [...list].sort((a, b) => when(b) - when(a));
}

const safeEqual = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

/**
 * Webhook signature: base64(HMAC-SHA256(secret, timestamp + rawBody)) in
 * x-webhook-signature / x-webhook-timestamp. Cashfree's docs show both
 * "timestamp + body" and "timestamp.body"; either is accepted, signed by
 * the test or live secret. Returns the signing mode, or null.
 */
export async function verifyWebhook(
  rawBody: string,
  timestamp: string | undefined,
  signature: string | undefined,
): Promise<CashfreeMode | null> {
  if (!rawBody || !timestamp || !signature) return null;
  for (const mode of ["test", "live"] as const) {
    const keys = await cashfreeKeys(mode);
    if (!keys) continue;
    for (const message of [timestamp + rawBody, `${timestamp}.${rawBody}`]) {
      const expected = createHmac("sha256", keys.secret)
        .update(message)
        .digest("base64");
      if (safeEqual(expected, signature)) return mode;
    }
  }
  return null;
}
