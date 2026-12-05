import { ArrowRight, Check, CircleAlert, X } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { formatCount, formatRate } from "@/lib/admin-analytics-format";
import { getPhotographerHealth } from "@/server/services/admin-photographer-overview";

function scoreColor(score: number) {
  return score >= 0.85
    ? "var(--viz-green)"
    : score >= 0.6
      ? "var(--viz-orange)"
      : "var(--viz-red)";
}

/** Profile completeness, 30-day performance and what to do next. */
export async function PhotographerHealthPanel({
  photographerId,
  isPublished,
}: {
  photographerId: string;
  isPublished: boolean;
}) {
  const health = await getPhotographerHealth(photographerId);
  if (!health) return null;
  const percent = Math.round(health.score * 100);
  const color = scoreColor(health.score);
  const stats = health.engagement;

  const figures = [
    { label: "Profile views", value: formatCount(stats?.views ?? 0) },
    { label: "Unique visitors", value: formatCount(stats?.visitors ?? 0) },
    {
      label: "Call / Email taps",
      value: formatCount(stats?.contactClicks ?? 0),
      hint: stats?.gated ? `${stats.gated} at sign-in` : undefined,
    },
    {
      label: "P4U enquiries",
      value: formatCount(stats?.p4uEnquiries ?? 0),
      hint:
        stats?.enquiryRate !== null && stats?.enquiryRate !== undefined
          ? `${formatRate(stats.enquiryRate)} of visitors`
          : undefined,
    },
    {
      label: "Booking page",
      value: formatCount(stats?.landingVisits ?? 0),
      hint: `${formatCount(stats?.landingEnquiries ?? 0)} enquiries`,
    },
    { label: "Booked", value: formatCount(stats?.booked ?? 0) },
  ];

  return (
    <section className="grid gap-4 rounded-2xl border border-border/70 bg-white p-5 shadow-sm lg:grid-cols-[260px_minmax(0,1fr)_minmax(0,1fr)] lg:gap-6 sm:p-6">
      <div>
        <p className="text-sm font-semibold text-slate-950">
          Profile completeness
        </p>
        <div className="mt-3 flex items-center gap-3">
          <span
            className="text-3xl font-semibold tabular-nums"
            style={{ color }}
          >
            {percent}%
          </span>
          <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full"
              style={{ width: `${percent}%`, background: color }}
            />
          </div>
        </div>
        <ul className="mt-4 space-y-1.5 text-sm">
          {health.checks.map((check) => (
            <li key={check.key} className="flex items-center gap-2">
              {check.done ? (
                <Check
                  className="size-4 shrink-0 text-[var(--viz-green)]"
                  aria-label="Done"
                />
              ) : (
                <X
                  className="size-4 shrink-0 text-[var(--viz-red)]"
                  aria-label="Missing"
                />
              )}
              <span
                className={check.done ? "text-slate-600" : "text-slate-950"}
              >
                {check.label}
              </span>
            </li>
          ))}
        </ul>
      </div>

      <div>
        <div className="flex items-baseline justify-between gap-2">
          <p className="text-sm font-semibold text-slate-950">Last 30 days</p>
          <Link
            href={
              `/admin/traffic/photographers/${photographerId}?range=30d` as Route
            }
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-950"
          >
            Full engagement <ArrowRight className="size-3" aria-hidden />
          </Link>
        </div>
        {isPublished ? (
          <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {figures.map((figure) => (
              <div
                key={figure.label}
                className="rounded-xl border border-slate-200 p-3"
              >
                <dt className="text-xs text-slate-500">{figure.label}</dt>
                <dd className="mt-1 text-lg font-semibold text-slate-950 tabular-nums">
                  {figure.value}
                </dd>
                {figure.hint ? (
                  <dd className="text-[11px] text-slate-500">{figure.hint}</dd>
                ) : null}
              </div>
            ))}
          </dl>
        ) : (
          <p className="mt-3 rounded-xl border border-dashed border-slate-200 p-4 text-sm text-slate-500">
            This profile isn&apos;t live, so it has no public traffic yet.
          </p>
        )}
      </div>

      <div>
        <p className="text-sm font-semibold text-slate-950">Action items</p>
        {health.actions.length === 0 ? (
          <p className="mt-3 flex items-center gap-2 text-sm text-slate-600">
            <Check className="size-4 text-[var(--viz-green)]" /> Nothing to do
            for this profile.
          </p>
        ) : (
          <ul className="mt-3 space-y-2">
            {health.actions.map((action) => (
              <li
                key={action}
                className="flex items-start gap-2 rounded-lg bg-[color-mix(in_oklab,var(--viz-orange)_8%,transparent)] px-3 py-2 text-sm text-slate-800"
              >
                <CircleAlert className="mt-0.5 size-4 shrink-0 text-[var(--viz-orange)]" />
                {action}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

export function PhotographerHealthPanelSkeleton() {
  return (
    <div
      className="h-72 animate-pulse rounded-2xl border border-border/70 bg-slate-50"
      aria-hidden
    />
  );
}
