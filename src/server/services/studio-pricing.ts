import "server-only";

import { studioBillingDal } from "@/server/db/dal/studio-billing";

export type PublicStudioPlan = {
  slug: string;
  name: string;
  description: string | null;
  /** Rupees. */
  price: number;
  interval: string;
  trialDays: number | null;
};

/**
 * Active P4U Studio plans for the public pricing page, in admin sort order.
 * Plans are managed by the production billing code; if the collection can't
 * be read, the page falls back to its "start for free" card rather than
 * failing.
 */
export async function getPublicStudioPlans(): Promise<PublicStudioPlan[]> {
  try {
    const plans = await studioBillingDal.listActivePlans();
    return plans
      .filter((plan) => Number.isFinite(plan.pricePaise) && plan.name)
      .map((plan) => ({
        slug: plan.slug || plan._id,
        name: plan.name,
        description: plan.description?.trim() || null,
        price: plan.pricePaise / 100,
        interval: plan.interval,
        trialDays: plan.trialDays && plan.trialDays > 0 ? plan.trialDays : null,
      }));
  } catch (error) {
    console.error("[pricing] could not load studio plans", error);
    return [];
  }
}
