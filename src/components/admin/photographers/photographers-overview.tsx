import {
  AlertTriangle,
  ArrowRight,
  BadgeCheck,
  CircleAlert,
  Eye,
  Hourglass,
  Inbox,
  Info,
  Sparkles,
  UserPlus,
  Users,
} from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { StatTile } from "@/components/admin/dashboard/stat-tile";
import { TrafficCard } from "@/components/admin/traffic/traffic-card";
import { formatCount, formatRate } from "@/lib/admin-analytics-format";
import { PHOTOGRAPHER_STATUS_COLORS } from "@/lib/admin-dashboard-colors";
import { cn } from "@/lib/utils";
import { getAdminPhotographerOverview } from "@/server/services/admin-photographer-overview";

const SEVERITY = {
  high: {
    icon: AlertTriangle,
    color: "var(--viz-red)",
    label: "Urgent",
  },
  medium: {
    icon: CircleAlert,
    color: "var(--viz-orange)",
    label: "Important",
  },
  low: { icon: Info, color: "var(--viz-blue)", label: "When you can" },
} as const;

/** Overview and action items above the photographer list. */
export async function PhotographersOverview() {
  const data = await getAdminPhotographerOverview();
  const { totals } = data;
  const pipelineMax = Math.max(...data.pipeline.map((step) => step.count), 1);
  const onboardingMax = Math.max(
    ...data.onboarding.map((step) => step.count),
    1,
  );

  return (
    <div className="space-y-6">
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile
          icon={Users}
          label="Live profiles"
          value={formatCount(totals.live)}
          subtext={`of ${formatCount(totals.all)} sign-ups · ${formatCount(totals.featured)} featured`}
        />
        <StatTile
          icon={Hourglass}
          label="Waiting for review"
          value={formatCount(totals.inReview)}
          subtext={
            totals.inReview
              ? `Oldest waiting ${totals.oldestWaitingDays} day${totals.oldestWaitingDays === 1 ? "" : "s"}`
              : "Queue is clear"
          }
          tone={totals.oldestWaitingDays >= 3 ? "highlight" : "default"}
        />
        <StatTile
          icon={UserPlus}
          label="New sign-ups (30 days)"
          value={formatCount(totals.newSignups)}
          change={{
            current: totals.newSignups,
            previous: totals.previousSignups,
          }}
          subtext={`${formatCount(totals.drafts)} still onboarding`}
        />
        <StatTile
          icon={BadgeCheck}
          label="Approved (30 days)"
          value={formatCount(totals.approvals)}
          change={{
            current: totals.approvals,
            previous: totals.previousApprovals,
          }}
          subtext={
            totals.medianApprovalDays !== null
              ? `Median ${totals.medianApprovalDays.toFixed(1)} days from sign-up to approval`
              : "No approvals in the last 90 days"
          }
        />
        <StatTile
          icon={Sparkles}
          label="Profile completeness"
          value={formatRate(totals.averageScore)}
          subtext={`Average across live profiles · ${formatCount(totals.complete)} fully complete`}
        />
        <StatTile
          icon={Eye}
          label="Profile views (30 days)"
          value={formatCount(data.engagement.views)}
          subtext={`${formatCount(data.engagement.visitors)} people · ${formatCount(data.engagement.legacyViews)} server-counted loads`}
        />
        <StatTile
          icon={Inbox}
          label="Enquiries via P4U (30 days)"
          value={formatCount(data.engagement.p4uEnquiries)}
          subtext={`${formatCount(data.engagement.landingEnquiries)} more from booking pages · ${formatCount(data.engagement.booked)} booked`}
        />
        <StatTile
          icon={Eye}
          label="Live profiles with no views"
          value={formatCount(data.engagement.publishedWithoutViews)}
          subtext="In the last 30 days (browser-counted)"
        />
      </section>

      <section className="grid gap-4 xl:grid-cols-[1.35fr_1fr]">
        <TrafficCard
          title="Action items"
          description="What needs attention, most urgent first. Each opens the matching photographers below."
        >
          {data.actionItems.length === 0 ? (
            <p className="rounded-lg border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">
              Nothing needs attention right now.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {data.actionItems.map((item) => {
                const severity = SEVERITY[item.severity];
                const Icon = severity.icon;
                return (
                  <li key={item.key} className="flex items-start gap-3 py-3">
                    <span
                      className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full"
                      style={{
                        color: severity.color,
                        background: `color-mix(in oklab, ${severity.color} 14%, transparent)`,
                      }}
                      title={severity.label}
                    >
                      <Icon className="size-4" aria-hidden />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-baseline gap-x-2 text-sm font-medium text-slate-950">
                        <span
                          className="text-base font-semibold tabular-nums"
                          style={{ color: severity.color }}
                        >
                          {formatCount(item.count)}
                        </span>
                        {item.title}
                      </p>
                      <p className="mt-0.5 text-sm text-slate-500">
                        {item.detail}
                      </p>
                    </div>
                    <Link
                      href={item.href as Route}
                      className="mt-0.5 inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
                    >
                      {item.cta}
                      <ArrowRight className="size-3" aria-hidden />
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </TrafficCard>

        <div className="grid content-start gap-4">
          <TrafficCard
            title="Pipeline"
            description="Every profile by review status. Click a stage to list it."
          >
            <ul className="space-y-2.5">
              {data.pipeline.map((step) => (
                <li key={step.key}>
                  <Link
                    href={`/admin/photographers?status=${step.key}` as Route}
                    className="group block"
                  >
                    <div className="mb-1 flex justify-between text-sm">
                      <span className="font-medium group-hover:underline">
                        {step.label}
                      </span>
                      <span className="text-slate-600 tabular-nums">
                        {formatCount(step.count)}
                      </span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${Math.max(step.count ? 2 : 0, (step.count / pipelineMax) * 100)}%`,
                          background:
                            PHOTOGRAPHER_STATUS_COLORS[
                              step.key as keyof typeof PHOTOGRAPHER_STATUS_COLORS
                            ],
                        }}
                      />
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          </TrafficCard>

          <TrafficCard
            title="Where sign-ups stop"
            description="Drafts by the onboarding step they're on"
          >
            <div className="flex h-28 items-end gap-2">
              {data.onboarding.map((step) => (
                <Link
                  key={step.step}
                  href={
                    `/admin/photographers?status=draft&stage=${step.step}` as Route
                  }
                  className="group flex flex-1 flex-col items-center gap-1"
                  title={`Step ${step.step}: ${step.title} · ${step.count} drafts`}
                >
                  <span className="text-xs text-slate-600 tabular-nums">
                    {formatCount(step.count)}
                  </span>
                  <span
                    className="w-full rounded-t bg-[var(--viz-orange)] opacity-80 transition group-hover:opacity-100"
                    style={{
                      height: `${Math.max(step.count ? 6 : 2, (step.count / onboardingMax) * 72)}px`,
                    }}
                  />
                </Link>
              ))}
            </div>
            <div className="mt-1.5 flex gap-2">
              {data.onboarding.map((step) => (
                <span
                  key={step.step}
                  className="flex-1 text-center text-[11px] leading-tight text-slate-500"
                >
                  {step.step}. {step.title}
                </span>
              ))}
            </div>
          </TrafficCard>
        </div>
      </section>

      <section className="grid gap-4 xl:grid-cols-[1.35fr_1fr]">
        <TrafficCard
          title="Supply vs demand by city"
          description="Live photographers against searches for that city in the last 30 days. Many searches per photographer, or searches with no results, mean recruit there."
        >
          {data.supply.length === 0 ? (
            <p className="text-sm text-slate-500">No data yet</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                    <th className="pb-2 font-medium">City</th>
                    <th className="pb-2 pl-3 text-right font-medium">
                      Live photographers
                    </th>
                    <th className="pb-2 pl-3 text-right font-medium">
                      Searches
                    </th>
                    <th className="pb-2 pl-3 text-right font-medium">
                      No results
                    </th>
                    <th className="pb-2 pl-3 text-right font-medium">
                      Searches / photographer
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.supply.map((row) => {
                    const gap =
                      row.photographers === 0 && row.searches > 0
                        ? "none"
                        : (row.searchesPerPhotographer ?? 0) >= 10
                          ? "thin"
                          : null;
                    return (
                      <tr
                        key={row.city}
                        className="border-b border-slate-100 last:border-0"
                      >
                        <td className="py-2.5 font-medium">
                          {row.city === "No city" ? (
                            row.city
                          ) : (
                            <Link
                              href={
                                `/admin/photographers?status=approved&city=${encodeURIComponent(row.city)}` as Route
                              }
                              className="hover:underline"
                            >
                              {row.city}
                            </Link>
                          )}
                        </td>
                        <td className="py-2.5 pl-3 text-right tabular-nums">
                          {formatCount(row.photographers)}
                        </td>
                        <td className="py-2.5 pl-3 text-right tabular-nums">
                          {formatCount(row.searches)}
                        </td>
                        <td className="py-2.5 pl-3 text-right tabular-nums">
                          {row.searches
                            ? formatRate(row.zeroResults / row.searches)
                            : "—"}
                        </td>
                        <td className="py-2.5 pl-3 text-right">
                          {gap === "none" ? (
                            <span className="rounded-full bg-[color-mix(in_oklab,var(--viz-red)_14%,transparent)] px-2 py-0.5 text-xs font-medium text-[var(--viz-red)]">
                              No photographers
                            </span>
                          ) : (
                            <span
                              className={cn(
                                "tabular-nums",
                                gap === "thin" &&
                                  "font-medium text-[var(--viz-orange)]",
                              )}
                            >
                              {row.searchesPerPhotographer === null
                                ? "—"
                                : row.searchesPerPhotographer.toFixed(1)}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </TrafficCard>

        <TrafficCard
          title="Most viewed (30 days)"
          description={
            <>
              Browser-counted views.{" "}
              <Link
                href={"/admin/traffic/photographers" as Route}
                className="font-medium text-slate-700 underline underline-offset-2"
              >
                Full leaderboard
              </Link>
            </>
          }
        >
          {data.topPhotographers.length === 0 ? (
            <p className="text-sm text-slate-500">No profile views yet</p>
          ) : (
            <ol className="space-y-3">
              {data.topPhotographers.map((row, index) => (
                <li
                  key={row.photographerId}
                  className="flex items-center gap-3"
                >
                  <span className="w-5 text-sm text-slate-400 tabular-nums">
                    {index + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <Link
                      href={
                        `/admin/traffic/photographers/${row.photographerId}?range=30d` as Route
                      }
                      className="block truncate text-sm font-medium hover:underline"
                    >
                      {row.name}
                    </Link>
                    <p className="text-xs text-slate-500">
                      {row.city ?? "No city"} · {formatCount(row.p4uEnquiries)}{" "}
                      enquiries · {formatRate(row.contactRate)} contact rate
                    </p>
                  </div>
                  <span className="text-sm font-medium tabular-nums">
                    {formatCount(row.views)}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </TrafficCard>
      </section>
    </div>
  );
}

export function PhotographersOverviewSkeleton() {
  return (
    <div className="space-y-6" aria-hidden>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 8 }, (_, index) => (
          <div
            // biome-ignore lint/suspicious/noArrayIndexKey: static placeholders
            key={index}
            className="h-28 animate-pulse rounded-lg bg-slate-100"
          />
        ))}
      </div>
      <div className="grid gap-4 xl:grid-cols-[1.35fr_1fr]">
        <div className="h-80 animate-pulse rounded-lg bg-slate-100" />
        <div className="h-80 animate-pulse rounded-lg bg-slate-100" />
      </div>
    </div>
  );
}
