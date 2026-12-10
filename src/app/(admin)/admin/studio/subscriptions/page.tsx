import {
  AlertTriangle,
  ArrowLeft,
  BadgeIndianRupee,
  CalendarClock,
  ChevronRight,
  CreditCard,
  Hourglass,
  Repeat,
} from "lucide-react";
import type { Metadata, Route } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { StatTile } from "@/components/admin/dashboard/stat-tile";
import { EmptyState } from "@/components/admin/ui/empty-state";
import { PageHeader } from "@/components/admin/ui/page-header";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { formatCount } from "@/lib/admin-analytics-format";
import type { SearchParamsRecord } from "@/lib/search-params";
import { cn } from "@/lib/utils";
import { getAdminAuthSession } from "@/server/auth/session";
import {
  type AdminSubscriptionRow,
  getAdminStudioSubscriptions,
  type SubscriptionStatusGroup,
} from "@/server/services/admin-studio-billing";

export const metadata: Metadata = { title: "Studio subscriptions" };

const BASE_PATH = "/admin/studio/subscriptions";

const rupees = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 2,
  minimumFractionDigits: 0,
});
const dateFormatter = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Asia/Kolkata",
});
const dateTimeFormatter = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "Asia/Kolkata",
});

function inr(paise: number) {
  return rupees.format(paise / 100);
}

function date(value: Date | null) {
  return value ? dateFormatter.format(value) : "—";
}

function dateTime(value: Date | null) {
  return value ? dateTimeFormatter.format(value) : "—";
}

function perInterval(interval: string) {
  return interval === "year" ? "/yr" : interval === "month" ? "/mo" : "";
}

function humanise(value: string) {
  const text = value.replaceAll("_", " ").toLowerCase();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const GROUP_LABELS: Record<SubscriptionStatusGroup | "all", string> = {
  all: "All",
  paying: "Paying",
  trial: "In trial",
  at_risk: "Payment issue",
  ended: "Ended",
  other: "Other",
};

const GROUP_STYLES: Record<SubscriptionStatusGroup, string> = {
  paying: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
  trial: "bg-sky-50 text-sky-700 ring-sky-600/20",
  at_risk: "bg-amber-50 text-amber-700 ring-amber-600/20",
  ended: "bg-slate-100 text-slate-600 ring-slate-500/20",
  other: "bg-slate-100 text-slate-600 ring-slate-500/20",
};

const TIMELINE_DOT: Record<"default" | "success" | "danger", string> = {
  default: "bg-slate-400",
  success: "bg-emerald-500",
  danger: "bg-rose-500",
};

function StatusPill({ row }: { row: AdminSubscriptionRow }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset",
        GROUP_STYLES[row.statusGroup],
      )}
    >
      {humanise(row.status)}
    </span>
  );
}

/** The next date that matters for this subscription, with its meaning. */
function nextMilestone(row: AdminSubscriptionRow) {
  if (row.endedAt) return { label: "Ended", value: row.endedAt };
  if (row.pastDueSince)
    return { label: "Past due since", value: row.pastDueSince };
  if (row.statusGroup === "trial")
    return {
      label: "Trial ends, first charge",
      value: row.firstChargeAt ?? row.currentPeriodEnd,
    };
  return { label: "Renews", value: row.currentPeriodEnd };
}

function parseGroup(params: SearchParamsRecord) {
  const value = Array.isArray(params.status) ? params.status[0] : params.status;
  return value && value in GROUP_LABELS
    ? (value as SubscriptionStatusGroup | "all")
    : "all";
}

export default async function AdminStudioSubscriptionsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParamsRecord>;
}) {
  await getAdminAuthSession({
    headers: await headers(),
    permission: "billing.view",
  });

  const group = parseGroup(await searchParams);
  const data = await getAdminStudioSubscriptions();
  const { stats } = data;
  const rows =
    group === "all"
      ? data.subscriptions
      : data.subscriptions.filter((row) => row.statusGroup === group);
  const groupCounts = new Map<string, number>([
    ["all", data.subscriptions.length],
  ]);
  for (const row of data.subscriptions) {
    groupCounts.set(
      row.statusGroup,
      (groupCounts.get(row.statusGroup) ?? 0) + 1,
    );
  }

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow={
          <Link
            href={"/admin/studio" as Route}
            className="inline-flex items-center gap-1 hover:text-slate-900"
          >
            <ArrowLeft className="size-3.5" /> P4U Studio
          </Link>
        }
        title="Studio subscriptions"
        description="Every studio that started a P4U Studio subscription, with its plan, status, payments and full history. Times are IST."
      />

      {data.webhookFailuresThisWeek > 0 ? (
        <div className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <p>
            {formatCount(data.webhookFailuresThisWeek)} Cashfree webhook
            {data.webhookFailuresThisWeek === 1 ? "" : "s"} in the last 7 days
            failed the signature check or errored. Failed webhooks are not
            applied, so renewals and payments can be missing here. See{" "}
            <a href="#gateway-events" className="font-medium underline">
              gateway events
            </a>
            .
          </p>
        </div>
      ) : null}

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile
          icon={BadgeIndianRupee}
          label="Monthly recurring revenue"
          value={inr(stats.mrrPaise)}
          subtext={`${formatCount(stats.paying)} paying · ${inr(stats.trialMrrPaise)} more if every trial converts`}
          tone="highlight"
        />
        <StatTile
          icon={Hourglass}
          label="In trial"
          value={formatCount(stats.trialing)}
          subtext="Card or mandate approved, first charge pending"
        />
        <StatTile
          icon={CreditCard}
          label="Collected"
          value={inr(stats.collectedPaise)}
          subtext={`${formatCount(stats.paymentsCount)} successful payment${stats.paymentsCount === 1 ? "" : "s"}, all time`}
        />
        <StatTile
          icon={Repeat}
          label="Studios ever subscribed"
          value={formatCount(stats.studiosEver)}
          subtext={`${formatCount(stats.atRisk)} with a payment issue · ${formatCount(stats.ended)} ended${stats.testSubscriptions ? ` · ${formatCount(stats.testSubscriptions)} test excluded` : ""}`}
        />
      </section>

      <Card className="rounded-lg border-slate-200 text-slate-950 shadow-sm">
        <CardHeader>
          <CardTitle>Plans</CardTitle>
          <CardDescription>
            Current prices; each subscription keeps the price it signed up at
          </CardDescription>
        </CardHeader>
        <CardContent>
          {data.plans.length === 0 ? (
            <p className="text-sm text-slate-500">No plans set up</p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {data.plans.map((plan) => (
                <div
                  key={plan.id}
                  className="rounded-lg border border-slate-200 p-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-medium">{plan.name}</p>
                    {plan.isActive ? null : (
                      <Badge variant="outline">Hidden</Badge>
                    )}
                  </div>
                  <p className="mt-1 text-2xl font-semibold tabular-nums">
                    {inr(plan.pricePaise)}
                    <span className="text-sm font-normal text-slate-500">
                      {perInterval(plan.interval)}
                    </span>
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {plan.trialDays
                      ? `${plan.trialDays}-day free trial`
                      : "No trial"}{" "}
                    · {formatCount(plan.paying)} paying ·{" "}
                    {formatCount(plan.trialing)} in trial
                  </p>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="rounded-lg border-slate-200 text-slate-950 shadow-sm">
        <CardHeader>
          <CardTitle>Subscriptions</CardTitle>
          <CardDescription>
            Newest first. Open a row for its full history.
          </CardDescription>
          <nav className="flex flex-wrap gap-2 pt-2">
            {(Object.keys(GROUP_LABELS) as (keyof typeof GROUP_LABELS)[])
              .filter((key) => key === "all" || groupCounts.has(key))
              .map((key) => (
                <Link
                  key={key}
                  href={
                    (key === "all"
                      ? BASE_PATH
                      : `${BASE_PATH}?status=${key}`) as Route
                  }
                  className={cn(
                    "rounded-full border px-3 py-1 text-xs font-medium",
                    group === key
                      ? "border-slate-950 bg-slate-950 text-white"
                      : "border-slate-200 text-slate-600 hover:bg-slate-50",
                  )}
                >
                  {GROUP_LABELS[key]} · {formatCount(groupCounts.get(key) ?? 0)}
                </Link>
              ))}
          </nav>
        </CardHeader>
        <CardContent>
          {rows.length === 0 ? (
            <EmptyState
              icon={CalendarClock}
              title="No subscriptions here yet"
              description="Studios appear here as soon as they start checkout."
            />
          ) : (
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
              {rows.map((row) => (
                <SubscriptionItem key={row.id} row={row} />
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card className="rounded-lg border-slate-200 text-slate-950 shadow-sm">
        <CardHeader>
          <CardTitle>Payments</CardTitle>
          <CardDescription>
            Every charge Cashfree reported, newest first
          </CardDescription>
        </CardHeader>
        <CardContent>
          {data.payments.length === 0 ? (
            <p className="text-sm text-slate-500">
              No payments yet. Trials are charged when they end.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                    <th className="pb-2 font-medium">When</th>
                    <th className="pb-2 font-medium">Studio</th>
                    <th className="pb-2 font-medium">Status</th>
                    <th className="pb-2 font-medium">Method</th>
                    <th className="pb-2 font-medium">Cashfree payment</th>
                    <th className="pb-2 text-right font-medium">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {data.payments.map((payment) => (
                    <tr
                      key={payment.id}
                      className="border-b border-slate-100 last:border-0"
                    >
                      <td className="py-2.5 text-slate-600">
                        {dateTime(payment.at)}
                      </td>
                      <td className="py-2.5 font-medium">
                        {payment.studioName}
                      </td>
                      <td
                        className={cn(
                          "py-2.5",
                          payment.successful
                            ? "text-emerald-700"
                            : "text-rose-700",
                        )}
                      >
                        {humanise(payment.status)}
                      </td>
                      <td className="py-2.5 text-slate-600">
                        {payment.method ? humanise(payment.method) : "—"}
                      </td>
                      <td className="py-2.5 font-mono text-xs text-slate-500">
                        {payment.cfPaymentId ?? "—"}
                      </td>
                      <td className="py-2.5 text-right tabular-nums">
                        {inr(payment.amountPaise)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card
        id="gateway-events"
        className="scroll-mt-6 rounded-lg border-slate-200 text-slate-950 shadow-sm"
      >
        <CardHeader>
          <CardTitle>Gateway events</CardTitle>
          <CardDescription>
            The last {formatCount(data.events.length)} webhooks from Cashfree. A
            signature mismatch usually means the webhook secret on the server
            differs from the one in the Cashfree dashboard.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {data.events.length === 0 ? (
            <p className="text-sm text-slate-500">No webhooks received yet</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                    <th className="pb-2 font-medium">Received</th>
                    <th className="pb-2 font-medium">Type</th>
                    <th className="pb-2 font-medium">Signature</th>
                    <th className="pb-2 font-medium">Applied</th>
                    <th className="pb-2 font-medium">Error</th>
                  </tr>
                </thead>
                <tbody>
                  {data.events.map((event) => (
                    <tr
                      key={event.id}
                      className="border-b border-slate-100 last:border-0"
                    >
                      <td className="py-2.5 text-slate-600">
                        {dateTime(event.receivedAt)}
                      </td>
                      <td className="py-2.5 font-mono text-xs">{event.type}</td>
                      <td
                        className={cn(
                          "py-2.5",
                          event.signatureValid
                            ? "text-emerald-700"
                            : "text-rose-700",
                        )}
                      >
                        {event.signatureValid ? "Valid" : "Mismatch"}
                      </td>
                      <td className="py-2.5 text-slate-600">
                        {event.processedAt ? dateTime(event.processedAt) : "No"}
                      </td>
                      <td className="py-2.5 text-slate-600">
                        {event.error ?? "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function SubscriptionItem({ row }: { row: AdminSubscriptionRow }) {
  const milestone = nextMilestone(row);

  return (
    <li>
      <details className="group">
        <summary className="grid cursor-pointer list-none grid-cols-[1fr_auto] items-center gap-x-4 gap-y-2 p-4 hover:bg-slate-50 md:grid-cols-[minmax(0,2fr)_minmax(0,1.3fr)_auto_minmax(0,1.2fr)_auto_auto] [&::-webkit-details-marker]:hidden">
          <div className="min-w-0">
            <p className="truncate font-medium">
              {row.studioName}
              {row.isLive ? null : (
                <Badge variant="outline" className="ml-2">
                  Test
                </Badge>
              )}
            </p>
            <p className="truncate text-xs text-slate-500">
              {row.ownerName ?? "No owner"}
              {row.ownerEmail ? ` · ${row.ownerEmail}` : ""}
            </p>
          </div>
          <div className="hidden min-w-0 md:block">
            <p className="truncate text-sm">{row.planName}</p>
            <p className="text-xs text-slate-500 tabular-nums">
              {inr(row.pricePaise)}
              {perInterval(row.interval)}
            </p>
          </div>
          <StatusPill row={row} />
          <div className="hidden min-w-0 md:block">
            <p className="text-xs text-slate-500">{milestone.label}</p>
            <p className="text-sm">{date(milestone.value)}</p>
          </div>
          <div className="hidden text-right md:block">
            <p className="text-xs text-slate-500">Paid</p>
            <p className="text-sm tabular-nums">{inr(row.paidPaise)}</p>
          </div>
          <ChevronRight className="hidden size-4 text-slate-400 transition-transform group-open:rotate-90 md:block" />
        </summary>

        <div className="grid gap-6 border-t border-slate-100 bg-slate-50/60 p-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
            {(
              [
                [
                  "Plan",
                  `${row.planName} · ${inr(row.pricePaise)}${perInterval(row.interval)}`,
                ],
                ["Status", humanise(row.status)],
                [
                  "Gateway status",
                  row.gatewayStatus ? humanise(row.gatewayStatus) : "—",
                ],
                ["Mode", row.isLive ? "Live" : "Test"],
                ["Checkout started", dateTime(row.startedAt)],
                ["Mandate approved", dateTime(row.activatedAt)],
                ["Trial", row.trialDays ? `${row.trialDays} days` : "None"],
                ["First charge", dateTime(row.firstChargeAt)],
                ["Current period ends", dateTime(row.currentPeriodEnd)],
                ["Last paid", dateTime(row.lastPaidAt)],
                [
                  "Payments",
                  `${formatCount(row.paymentsCount)} · ${inr(row.paidPaise)}`,
                ],
                ["Failed payments", formatCount(row.failedPayments)],
                ...(row.pastDueSince
                  ? [["Past due since", dateTime(row.pastDueSince)]]
                  : []),
                ...(row.endedAt ? [["Ended", dateTime(row.endedAt)]] : []),
                ...(row.cancelReason
                  ? [["Cancel reason", row.cancelReason]]
                  : []),
                ...(row.startedByName
                  ? [["Started by", row.startedByName]]
                  : []),
                [
                  "Studio",
                  [
                    row.studioCity,
                    row.studioKind === "solo"
                      ? "Solo"
                      : row.studioKind
                        ? "Team"
                        : null,
                  ]
                    .filter(Boolean)
                    .join(" · ") || "—",
                ],
                [
                  `${row.provider ? humanise(row.provider) : "Gateway"} subscription`,
                  row.gatewaySubscriptionId ?? "—",
                ],
                ...(row.note ? [["Note", row.note]] : []),
              ] as [string, string][]
            ).map(([term, value]) => (
              <div key={term} className="min-w-0">
                <dt className="text-xs text-slate-500">{term}</dt>
                <dd className="mt-0.5 break-words">{value}</dd>
              </div>
            ))}
          </dl>

          <div>
            <p className="mb-3 text-xs font-medium uppercase tracking-wide text-slate-500">
              History
            </p>
            {row.timeline.length === 0 ? (
              <p className="text-sm text-slate-500">No history recorded</p>
            ) : (
              <ol className="relative space-y-4 border-l border-slate-200 pl-5">
                {row.timeline.map((item, index) => (
                  <li
                    key={`${item.at.getTime()}-${index}`}
                    className="relative"
                  >
                    <span
                      className={cn(
                        "absolute top-1.5 -left-[25px] size-2.5 rounded-full ring-4 ring-slate-50",
                        TIMELINE_DOT[item.tone],
                      )}
                    />
                    <p className="text-sm font-medium">{item.title}</p>
                    <p className="text-xs text-slate-500">
                      {dateTime(item.at)}
                      {item.detail ? ` · ${item.detail}` : ""}
                    </p>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </div>
      </details>
    </li>
  );
}
