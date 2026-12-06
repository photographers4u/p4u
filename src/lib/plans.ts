/**
 * Paid plans for P4U Studio (Milestone E). A super admin creates plans and
 * sets what each one unlocks; studios without a plan get FREE_ENTITLEMENTS.
 * Client-safe: no server imports.
 */

export const planIntervalValues = ["month", "year"] as const;
export type PlanInterval = (typeof planIntervalValues)[number];

export type Entitlements = {
  /** Contact Sheet, the photo selection engine (Milestone F). */
  contactSheet: boolean;
  /** Contact Sheets that can be open at once. */
  maxActiveSheets: number;
  /** Contact Sheet storage quota. */
  storageGb: number;
  /** RAW files (.CR3, .NEF...) in Contact Sheets, not just JPEG/PNG. */
  rawUploads: boolean;
  /** 0–1: extra weight in the "Recommended" explore sort. */
  searchBoost: number;
  /** "Pro" badge on the public profile. */
  verifiedBadge: boolean;
};

export const FREE_ENTITLEMENTS: Entitlements = {
  contactSheet: false,
  maxActiveSheets: 0,
  storageGb: 0,
  rawUploads: false,
  searchBoost: 0,
  verifiedBadge: false,
};

export const subscriptionStatusValues = [
  /** Checkout started; waiting for the UPI Autopay approval. */
  "pending",
  /** Approved; the first debit is after the free trial. */
  "trialing",
  "active",
  /** A debit failed; Cashfree retries. Access for PAST_DUE_GRACE_DAYS. */
  "past_due",
  /** Stopped; access runs to the end of what was paid. */
  "cancelled",
  /** Over: no access. */
  "expired",
  /** Checkout never approved. */
  "abandoned",
] as const;
export type SubscriptionStatus = (typeof subscriptionStatusValues)[number];

export const subscriptionStatusLabels: Record<SubscriptionStatus, string> = {
  pending: "Waiting for approval",
  trialing: "Free trial",
  active: "Active",
  past_due: "Payment failed",
  cancelled: "Cancelled",
  expired: "Expired",
  abandoned: "Not completed",
};

/** Days a studio keeps Pro after a failed debit, then it's read-only. */
export const PAST_DUE_GRACE_DAYS = 7;

export function formatPlanPrice(pricePaise: number, interval: PlanInterval) {
  const rupees = (pricePaise / 100).toLocaleString("en-IN", {
    maximumFractionDigits: 2,
  });
  return `₹${rupees}/${interval === "year" ? "year" : "month"}`;
}

/** Plain-language list of what a plan unlocks, for plan cards. */
export function describeEntitlements(e: Entitlements): string[] {
  const lines: string[] = [];
  if (e.contactSheet) {
    lines.push(
      e.maxActiveSheets > 0
        ? `Contact Sheet: ${e.maxActiveSheets} active client selections`
        : "Contact Sheet: unlimited client selections",
    );
    if (e.storageGb > 0) lines.push(`${e.storageGb} GB photo storage`);
    if (e.rawUploads) lines.push("RAW files (.CR3, .NEF, .ARW…)");
  }
  if (e.searchBoost > 0) lines.push("Higher in search results");
  if (e.verifiedBadge) lines.push("Pro badge on your profile");
  return lines;
}
