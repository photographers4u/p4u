import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  IndianRupee,
  Receipt,
  TriangleAlert,
  Users,
} from "lucide-react";
import type { Metadata, Route } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import {
  CompDialog,
  EndCompButton,
  PaymentModeSwitch,
  PlanEditor,
} from "@/components/admin/billing-actions";
import { StatTile } from "@/components/admin/dashboard/stat-tile";
import { EmptyState } from "@/components/admin/ui/empty-state";
import { PageHeader } from "@/components/admin/ui/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  describeEntitlements,
  formatPlanPrice,
  subscriptionStatusLabels,
} from "@/lib/plans";
import type { SearchParamsRecord } from "@/lib/search-params";
import { cn } from "@/lib/utils";
import { getAdminAuthSession } from "@/server/auth/session";
import { secretSourceStatus } from "@/server/gcp/secrets";
import { cashfreeKeys, cashfreeMode } from "@/server/payments/cashfree";
import {
  fetchCashfreeLedger,
  getAdminBillingOverview,
  getBillingCalendar,
} from "@/server/services/billing";

export const metadata: Metadata = { title: "Plans & billing" };
export const dynamic = "force-dynamic";

const TABS = {
  plans: "Plans",
  subscribers: "Subscribers",
  transactions: "Transactions",
  calendar: "Debit calendar",
} as const;
type Tab = keyof typeof TABS;

const inr = (paise: number) =>
  `₹${(paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const dateFmt = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Asia/Kolkata",
});
const dateTimeFmt = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "Asia/Kolkata",
});
const fmtDate = (value: Date | string | null) =>
  value ? dateFmt.format(new Date(value)) : "—";

const PAYMENT_TONE: Record<string, string> = {
  SUCCESS: "bg-emerald-50 text-emerald-700",
  FAILED: "bg-red-50 text-red-700",
  PENDING: "bg-amber-50 text-amber-700",
  INITIALIZED: "bg-slate-100 text-slate-600",
};

function istMonth() {
  return new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 7);
}
function shiftMonth(month: string, by: number) {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7);
}

export default async function AdminBillingPage({
  searchParams,
}: {
  searchParams: Promise<SearchParamsRecord>;
}) {
  await getAdminAuthSession({
    headers: await headers(),
    permission: "plans.manage",
  });
  const params = await searchParams;
  const tab = (
    typeof params.tab === "string" && params.tab in TABS ? params.tab : "plans"
  ) as Tab;
  const [overview, mode, testKeys, liveKeys] = await Promise.all([
    getAdminBillingOverview(),
    cashfreeMode(),
    cashfreeKeys("test"),
    cashfreeKeys("live"),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Plans & billing"
        description="Studio plans paid by UPI Autopay through Cashfree."
        actions={
          <div className="flex gap-2">
            <CompDialog plans={overview.plans} />
            <PlanEditor />
          </div>
        }
      />

      <PaymentModeSwitch
        mode={mode}
        available={{
          test: Boolean(testKeys),
          live: Boolean(liveKeys),
        }}
        keySource={secretSourceStatus()}
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile
          icon={IndianRupee}
          label="Monthly recurring revenue"
          value={inr(overview.mrrPaise)}
          subtext="Paying studios; yearly plans ÷ 12"
          tone="highlight"
        />
        <StatTile
          icon={Users}
          label="Studios on a plan"
          value={String(overview.subscribers.length)}
          subtext="Paying, trial and free grants"
        />
        <StatTile
          icon={CalendarDays}
          label="On free trial"
          value={String(overview.trialing)}
        />
        <StatTile
          icon={TriangleAlert}
          label="Payment failed"
          value={String(overview.pastDue)}
          subtext="Cashfree is retrying"
        />
      </div>

      <nav className="flex gap-1 overflow-x-auto border-b">
        {(Object.keys(TABS) as Tab[]).map((value) => (
          <Link
            key={value}
            href={`/admin/billing?tab=${value}` as Route}
            className={cn(
              "-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium",
              tab === value
                ? "border-primary text-primary"
                : "border-transparent text-slate-500 hover:text-slate-900",
            )}
          >
            {TABS[value]}
          </Link>
        ))}
      </nav>

      {tab === "plans" && <PlansTab plans={overview.plans} />}
      {tab === "subscribers" && (
        <SubscribersTab subscribers={overview.subscribers} />
      )}
      {tab === "transactions" && <TransactionsTab />}
      {tab === "calendar" && (
        <CalendarTab
          month={
            typeof params.month === "string" &&
            /^\d{4}-\d{2}$/.test(params.month)
              ? params.month
              : istMonth()
          }
        />
      )}
    </div>
  );
}

function PlansTab({
  plans,
}: {
  plans: Awaited<ReturnType<typeof getAdminBillingOverview>>["plans"];
}) {
  if (plans.length === 0) {
    return (
      <EmptyState
        icon={CreditCard}
        title="No plans yet"
        description="Create the first plan, e.g. Pro at ₹299 a month with Contact Sheet."
        action={<PlanEditor />}
      />
    );
  }
  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {plans.map((plan) => (
        <div key={plan.id} className="flex flex-col rounded-lg border p-5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="font-semibold text-slate-950">{plan.name}</h3>
              <p className="text-2xl font-semibold tracking-tight">
                {formatPlanPrice(plan.pricePaise, plan.interval)}
              </p>
            </div>
            <Badge variant={plan.isActive ? "default" : "secondary"}>
              {plan.isActive ? "On sale" : "Hidden"}
            </Badge>
          </div>
          {plan.description ? (
            <p className="mt-1 text-sm text-slate-500">{plan.description}</p>
          ) : null}
          <ul className="mt-3 flex-1 space-y-1 text-sm text-slate-700">
            {plan.trialDays > 0 ? (
              <li>{plan.trialDays}-day free trial</li>
            ) : null}
            {[...describeEntitlements(plan.entitlements), ...plan.features].map(
              (line) => (
                <li key={line}>• {line}</li>
              ),
            )}
          </ul>
          <div className="mt-4 flex items-center justify-between border-t pt-3 text-sm">
            <span className="text-slate-500">
              {plan.subscribers} studio{plan.subscribers === 1 ? "" : "s"}
            </span>
            <PlanEditor plan={plan} />
          </div>
        </div>
      ))}
    </div>
  );
}

function SubscribersTab({
  subscribers,
}: {
  subscribers: Awaited<
    ReturnType<typeof getAdminBillingOverview>
  >["subscribers"];
}) {
  if (subscribers.length === 0) {
    return (
      <EmptyState
        icon={Users}
        title="No studios on a plan yet"
        description="They appear here once UPI Autopay is approved, or when you give a plan free."
      />
    );
  }
  return (
    <div className="overflow-x-auto rounded-lg border">
      <table className="w-full text-sm">
        <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
          <tr>
            <th className="px-4 py-2.5">Studio</th>
            <th className="px-4 py-2.5">Plan</th>
            <th className="px-4 py-2.5">Status</th>
            <th className="px-4 py-2.5">Pro until</th>
            <th className="px-4 py-2.5">Started</th>
            <th className="px-4 py-2.5" />
          </tr>
        </thead>
        <tbody className="divide-y">
          {subscribers.map((sub) => (
            <tr key={sub.id}>
              <td className="px-4 py-3">
                <div className="font-medium text-slate-950">
                  {sub.studioName}
                </div>
                <div className="text-xs text-slate-500">
                  {sub.studioPhone ?? ""}
                  {sub.gatewayId ? ` · ${sub.gatewayId}` : ""}
                </div>
              </td>
              <td className="px-4 py-3">
                {sub.plan.name}
                <div className="text-xs text-slate-500">
                  {sub.provider === "manual"
                    ? "Given free"
                    : formatPlanPrice(sub.plan.pricePaise, sub.plan.interval)}
                </div>
              </td>
              <td className="px-4 py-3">
                <Badge variant="outline">
                  {subscriptionStatusLabels[sub.status]}
                </Badge>
                {sub.gatewayStatus ? (
                  <div className="mt-1 text-xs text-slate-500">
                    Cashfree: {sub.gatewayStatus}
                  </div>
                ) : null}
              </td>
              <td className="px-4 py-3">{fmtDate(sub.currentPeriodEnd)}</td>
              <td className="px-4 py-3">{fmtDate(sub.activatedAt)}</td>
              <td className="px-4 py-3 text-right">
                {sub.provider === "manual" ? (
                  <EndCompButton id={sub.id} />
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

async function TransactionsTab() {
  const ledger = await fetchCashfreeLedger();
  const charges = ledger.payments.filter((p) => p.type === "CHARGE");
  const collected = charges
    .filter((p) => p.status === "SUCCESS")
    .reduce((sum, p) => sum + p.amountPaise, 0);
  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-500">
        Read live from Cashfree for {ledger.mandates} UPI Autopay mandate
        {ledger.mandates === 1 ? "" : "s"} · {inr(collected)} collected in
        debits shown.
        {ledger.errors.length > 0
          ? ` Couldn't reach Cashfree for ${ledger.errors.length}.`
          : ""}
      </p>
      {ledger.payments.length === 0 ? (
        <EmptyState
          icon={Receipt}
          title="No transactions yet"
          description="Approvals (₹1, refunded) and monthly debits appear here straight from Cashfree."
        />
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-2.5">When</th>
                <th className="px-4 py-2.5">Studio</th>
                <th className="px-4 py-2.5">Type</th>
                <th className="px-4 py-2.5 text-right">Amount</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5">Cashfree payment</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {ledger.payments.map((p) => (
                <tr key={`${p.gatewayId}-${p.id}-${p.type}`}>
                  <td className="whitespace-nowrap px-4 py-3">
                    {p.initiatedAt
                      ? dateTimeFmt.format(new Date(p.initiatedAt))
                      : p.scheduledFor
                        ? `Due ${fmtDate(p.scheduledFor)}`
                        : "—"}
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-medium">{p.studioName}</div>
                    <div className="text-xs text-slate-500">{p.planName}</div>
                  </td>
                  <td className="px-4 py-3">
                    {p.type === "AUTH" ? "Approval (₹1, refunded)" : "Debit"}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {inr(p.amountPaise)}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-xs font-medium",
                        PAYMENT_TONE[p.status] ?? "bg-slate-100 text-slate-600",
                      )}
                    >
                      {p.status || "—"}
                    </span>
                    {p.failureReason ? (
                      <div className="mt-1 text-xs text-red-600">
                        {p.failureReason}
                      </div>
                    ) : null}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-slate-500">
                    {p.id}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

async function CalendarTab({ month }: { month: string }) {
  const calendar = await getBillingCalendar(month);
  const [y, m] = month.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1));
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  // Monday-first grid.
  const lead = (first.getUTCDay() + 6) % 7;
  const today = new Date(Date.now() + 5.5 * 3_600_000)
    .toISOString()
    .slice(0, 10);
  const cells: (string | null)[] = [
    ...Array.from({ length: lead }, () => null),
    ...Array.from(
      { length: daysInMonth },
      (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`,
    ),
  ];
  while (cells.length % 7) cells.push(null);
  const label = first.toLocaleDateString("en-IN", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button asChild variant="outline" size="icon">
            <Link
              href={
                `/admin/billing?tab=calendar&month=${shiftMonth(month, -1)}` as Route
              }
              aria-label="Previous month"
            >
              <ChevronLeft />
            </Link>
          </Button>
          <h2 className="min-w-40 text-center font-semibold">{label}</h2>
          <Button asChild variant="outline" size="icon">
            <Link
              href={
                `/admin/billing?tab=calendar&month=${shiftMonth(month, 1)}` as Route
              }
              aria-label="Next month"
            >
              <ChevronRight />
            </Link>
          </Button>
        </div>
        <p className="text-sm text-slate-500">
          Collected {inr(calendar.totals.collectedPaise)} · Expected{" "}
          {inr(calendar.totals.expectedPaise)} · Failed {calendar.totals.failed}
        </p>
      </div>
      {calendar.errors.length > 0 ? (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          Couldn't reach Cashfree for {calendar.errors.length} subscription
          {calendar.errors.length === 1 ? "" : "s"}; their debits are missing
          below. Check the keys for that mode.
        </p>
      ) : null}

      <div className="overflow-x-auto">
        <div className="grid min-w-[720px] grid-cols-7 overflow-hidden rounded-lg border bg-slate-200 [gap:1px]">
          {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
            <div
              key={d}
              className="bg-slate-50 px-2 py-1.5 text-xs font-medium uppercase text-slate-500"
            >
              {d}
            </div>
          ))}
          {cells.map((key, index) => {
            const entry = key ? calendar.days[key] : undefined;
            return (
              <div
                key={key ?? `blank-${index}`}
                className={cn(
                  "min-h-24 bg-white p-1.5",
                  !key && "bg-slate-50",
                  key === today && "ring-2 ring-inset ring-primary/40",
                )}
              >
                {key ? (
                  <>
                    <div className="text-xs font-medium text-slate-500">
                      {Number(key.slice(8))}
                    </div>
                    <div className="mt-1 space-y-1">
                      {entry?.payments.map((p) => (
                        <div
                          key={`${p.gatewayId}-${p.id}`}
                          title={`${p.studioName} · ${p.planName} · ${p.status}${p.failureReason ? ` · ${p.failureReason}` : ""}`}
                          className={cn(
                            "truncate rounded px-1 py-0.5 text-[11px]",
                            PAYMENT_TONE[p.status] ??
                              "bg-slate-100 text-slate-600",
                          )}
                        >
                          {inr(p.amountPaise)} {p.studioName}
                        </div>
                      ))}
                      {entry?.upcoming.map((u) => (
                        <div
                          key={`${u.gatewayId}-${u.date}`}
                          title={`${u.studioName} · ${u.planName} · ${u.projected ? "projected" : "next debit per Cashfree"}`}
                          className={cn(
                            "truncate rounded border border-dashed px-1 py-0.5 text-[11px]",
                            u.projected
                              ? "border-slate-300 text-slate-500"
                              : "border-sky-300 bg-sky-50 text-sky-700",
                          )}
                        >
                          {inr(u.amountPaise)} {u.studioName}
                        </div>
                      ))}
                    </div>
                  </>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>
      <div className="flex flex-wrap gap-4 text-xs text-slate-500">
        <span className="flex items-center gap-1.5">
          <span className="size-3 rounded bg-emerald-100" /> Debited
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-3 rounded bg-red-100" /> Failed
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-3 rounded border border-dashed border-sky-300 bg-sky-50" />{" "}
          Next debit (Cashfree)
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-3 rounded border border-dashed border-slate-300" />{" "}
          Later cycles (projected)
        </span>
      </div>
    </div>
  );
}
