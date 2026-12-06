import {
  Check,
  CreditCard,
  Download,
  Receipt,
  TriangleAlert,
} from "lucide-react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import {
  CancelPlanButton,
  CheckoutButton,
  CheckoutReturn,
  PendingCheckoutWatcher,
} from "@/components/studio/billing-actions";
import {
  EmptyState,
  Pill,
  StudioCard,
  StudioPageHeader,
} from "@/components/studio/studio-ui";
import {
  describeEntitlements,
  formatPlanPrice,
  PAST_DUE_GRACE_DAYS,
  subscriptionStatusLabels,
} from "@/lib/plans";
import type { SearchParamsRecord } from "@/lib/search-params";
import { formatReceiptNumber } from "@/server/pdf/billing-receipt-pdf";
import { getBillingOverview } from "@/server/services/billing";
import { getStudioPageContext } from "@/server/services/studio";

export const metadata: Metadata = { title: "Plans & billing" };

const dateFmt = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Asia/Kolkata",
});
const fmt = (d: Date | null | undefined) => (d ? dateFmt.format(d) : null);
const inr = (paise: number) =>
  `₹${(paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

const STATUS_TONE: Record<string, string> = {
  active: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  trialing: "bg-sky-50 text-sky-700 ring-sky-200",
  past_due: "bg-red-50 text-red-700 ring-red-200",
  cancelled: "bg-slate-50 text-slate-600 ring-slate-200",
};

export default async function StudioBillingPage({
  searchParams,
}: {
  searchParams: Promise<SearchParamsRecord>;
}) {
  const { studio } = await getStudioPageContext(
    await headers(),
    "billing.manage",
  );
  const params = await searchParams;
  const returning =
    typeof params.autopay === "string" &&
    /^p4u_[a-z0-9_]+$/.test(params.autopay)
      ? params.autopay
      : null;
  const { current, pending, plans, payments, trialEligible, configured } =
    await getBillingOverview(studio.id);

  return (
    <>
      <StudioPageHeader
        title="Plans & billing"
        subtitle="Your P4U plan, UPI Autopay and receipts."
      />

      {returning ? <CheckoutReturn gatewayId={returning} /> : null}

      {current?.status === "past_due" ? (
        <div className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" />
          <p>
            Your last UPI Autopay debit failed. Cashfree will retry; keep enough
            money in the linked account, or set up Autopay again below. Pro
            stays on for {PAST_DUE_GRACE_DAYS} days from the failed payment.
          </p>
        </div>
      ) : null}

      {!returning && pending && !current && pending.gatewayId ? (
        <PendingCheckoutWatcher gatewayId={pending.gatewayId}>
          <div className="rounded-xl border border-sky-200 bg-sky-50 p-4 text-sm text-sky-800">
            Your UPI Autopay approval for {pending.plan.name} is waiting on the
            bank. This page updates once it's approved.
          </div>
        </PendingCheckoutWatcher>
      ) : null}

      <StudioCard className="max-w-3xl p-6">
        <p className="text-sm font-medium text-muted-foreground">
          Current plan
        </p>
        {current ? (
          <div className="mt-2 space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-xl font-semibold text-slate-950">
                {current.plan.name}
              </h2>
              <Pill className={STATUS_TONE[current.status]}>
                {current.provider === "manual"
                  ? "Given by P4U"
                  : subscriptionStatusLabels[current.status]}
              </Pill>
            </div>
            <p className="text-sm text-muted-foreground">
              {current.provider === "manual"
                ? `Free until ${fmt(current.currentPeriodEnd)}.`
                : current.status === "trialing"
                  ? `Free trial until ${fmt(current.currentPeriodEnd)}. The first debit of ${formatPlanPrice(current.plan.pricePaise, current.plan.interval)} is then.`
                  : current.status === "cancelled"
                    ? `Cancelled. Pro stays on until ${fmt(current.currentPeriodEnd)}.`
                    : `${formatPlanPrice(current.plan.pricePaise, current.plan.interval)} by UPI Autopay. Renews ${fmt(current.currentPeriodEnd)}.`}
            </p>
            <ul className="grid gap-1.5 text-sm sm:grid-cols-2">
              {describeEntitlements(current.plan.entitlements).map((line) => (
                <li key={line} className="flex items-center gap-2">
                  <Check className="size-4 text-primary" />
                  {line}
                </li>
              ))}
            </ul>
            {current.provider === "cashfree" &&
            current.status !== "cancelled" ? (
              <div className="border-t pt-3">
                <CancelPlanButton until={fmt(current.currentPeriodEnd)} />
              </div>
            ) : null}
          </div>
        ) : (
          <div className="mt-2">
            <h2 className="text-xl font-semibold text-slate-950">Free</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Enquiries, quotes, projects, invoices and your public profile are
              free forever. Upgrade for Contact Sheet and more.
            </p>
          </div>
        )}
      </StudioCard>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">
          {current ? "Change plan" : "Upgrade"}
        </h2>
        {!configured ? (
          <StudioCard className="max-w-3xl p-5 text-sm text-muted-foreground">
            Payments aren't switched on yet. Please check back soon.
          </StudioCard>
        ) : plans.length === 0 ? (
          <StudioCard className="max-w-3xl">
            <EmptyState
              icon={CreditCard}
              title="Plans are coming soon"
              description="We're getting Pro ready. You'll see it here."
            />
          </StudioCard>
        ) : (
          <div className="grid max-w-5xl gap-4 md:grid-cols-2 xl:grid-cols-3">
            {plans.map((plan) => {
              const isCurrent =
                current?.planId === plan.id &&
                current.provider === "cashfree" &&
                (current.status === "active" || current.status === "trialing");
              const resetup =
                current?.planId === plan.id && current.status === "past_due";
              return (
                <StudioCard key={plan.id} className="flex flex-col p-5">
                  <h3 className="font-semibold text-slate-950">{plan.name}</h3>
                  <p className="mt-1 text-2xl font-semibold tracking-tight">
                    {formatPlanPrice(plan.pricePaise, plan.interval)}
                  </p>
                  {plan.description ? (
                    <p className="mt-1 text-sm text-muted-foreground">
                      {plan.description}
                    </p>
                  ) : null}
                  <ul className="mt-4 flex-1 space-y-1.5 text-sm">
                    {[
                      ...describeEntitlements(plan.entitlements),
                      ...plan.features,
                    ].map((line) => (
                      <li key={line} className="flex gap-2">
                        <Check className="mt-0.5 size-4 shrink-0 text-primary" />
                        {line}
                      </li>
                    ))}
                  </ul>
                  <div className="mt-5">
                    {isCurrent ? (
                      <p className="rounded-lg bg-slate-50 py-2 text-center text-sm font-medium text-slate-600">
                        Your plan
                      </p>
                    ) : (
                      <CheckoutButton
                        planId={plan.id}
                        label={
                          resetup
                            ? "Set up Autopay again"
                            : trialEligible && plan.trialDays > 0
                              ? `Start ${plan.trialDays}-day free trial`
                              : current
                                ? `Switch to ${plan.name}`
                                : `Upgrade to ${plan.name}`
                        }
                      />
                    )}
                    <p className="mt-2 text-center text-xs text-muted-foreground">
                      UPI Autopay: approve once (₹1, refunded). Cancel anytime.
                    </p>
                  </div>
                </StudioCard>
              );
            })}
          </div>
        )}
      </section>

      <section className="max-w-3xl space-y-3">
        <h2 className="text-lg font-semibold">Billing history</h2>
        <StudioCard className="overflow-hidden">
          {payments.length === 0 ? (
            <EmptyState
              icon={Receipt}
              title="No payments yet"
              description="Each UPI Autopay debit shows here with a receipt."
            />
          ) : (
            <ul className="divide-y divide-slate-100">
              {payments.map((payment) => (
                <li
                  key={payment.id}
                  className="flex items-center gap-3 px-5 py-3 text-sm"
                >
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-slate-950">
                      {payment.planName} · {inr(payment.amountPaise)}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {formatReceiptNumber(payment.number)} · Paid{" "}
                      {fmt(payment.paidAt)} · Covers until{" "}
                      {fmt(payment.periodEnd)}
                    </p>
                  </div>
                  <a
                    href={`/api/studio/billing/receipts/${payment.id}/pdf`}
                    className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-primary hover:bg-primary/5"
                  >
                    <Download className="size-4" />
                    Receipt
                  </a>
                </li>
              ))}
            </ul>
          )}
        </StudioCard>
      </section>
    </>
  );
}
