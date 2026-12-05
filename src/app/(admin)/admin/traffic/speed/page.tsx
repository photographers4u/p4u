import type { Metadata } from "next";
import { formatChange, formatCount } from "@/components/admin/traffic/format";
import { TrafficCard } from "@/components/admin/traffic/traffic-card";
import {
  formatVital,
  RATING_STYLES,
  RatingBar,
  RatingDot,
  VITAL_INFO,
} from "@/components/admin/traffic/traffic-charts";
import type { SearchParamsRecord } from "@/lib/search-params";
import { parseTrafficFilters } from "@/lib/traffic-filters";
import {
  getTrafficSpeed,
  rateVital,
  type TrafficSpeed,
} from "@/server/services/admin-site-analytics";

export const metadata: Metadata = { title: "Speed · Website traffic" };

const CARD_VITALS = ["lcp", "inp", "cls", "fcp", "ttfb"] as const;
const TABLE_VITALS = ["lcp", "inp", "cls", "ttfb"] as const;

type SpeedRow = TrafficSpeed["byDevice"][number];

function VitalsTable({
  rows,
  firstColumn,
}: {
  rows: SpeedRow[];
  firstColumn: string;
}) {
  if (rows.length === 0) {
    return (
      <p className="text-sm text-slate-500">No speed data in this range yet</p>
    );
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[560px] text-sm">
        <thead>
          <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
            <th className="pb-2 font-medium">{firstColumn}</th>
            {TABLE_VITALS.map((name) => (
              <th
                key={name}
                title={VITAL_INFO[name].label}
                className="pb-2 pl-3 text-right font-medium"
              >
                {VITAL_INFO[name].short}
              </th>
            ))}
            <th className="pb-2 pl-3 text-right font-medium">Page loads</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={row.key}
              className="border-b border-slate-100 last:border-0"
            >
              <td className="max-w-[280px] truncate py-2.5 font-medium">
                {row.label}
              </td>
              {TABLE_VITALS.map((name) => (
                <td key={name} className="py-2.5 pl-3 text-right tabular-nums">
                  <span className="inline-flex items-center gap-1.5">
                    <RatingDot rating={rateVital(name, row[name])} />
                    {formatVital(name, row[name])}
                  </span>
                </td>
              ))}
              <td className="py-2.5 pl-3 text-right text-slate-500 tabular-nums">
                {formatCount(row.samples)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default async function TrafficSpeedPage({
  searchParams,
}: {
  searchParams: Promise<SearchParamsRecord>;
}) {
  const filters = parseTrafficFilters(await searchParams);
  const data = await getTrafficSpeed(filters);
  const { summary, previousSummary } = data;

  return (
    <div className="space-y-6">
      <p className="max-w-3xl text-sm text-slate-500">
        Real-visitor Core Web Vitals, measured in each visitor&apos;s browser on
        the page they landed on. Values are the 75th percentile (what 3 out of 4
        page loads beat), the measure Google uses for search ranking.{" "}
        {summary
          ? `Based on ${formatCount(summary.samples)} page loads.`
          : "No page loads measured in this range yet."}
      </p>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {CARD_VITALS.map((name) => {
          const value = summary?.p75[name] ?? null;
          const before = previousSummary?.p75[name] ?? null;
          const rating = rateVital(name, value);
          const change =
            value !== null && before !== null && before > 0
              ? formatChange(value, before)
              : null;
          return (
            <div
              key={name}
              className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-white p-4 shadow-sm"
            >
              <p className="text-xs font-medium text-slate-500">
                {VITAL_INFO[name].label} ({VITAL_INFO[name].short})
              </p>
              <p className="flex items-center gap-2 text-2xl font-semibold text-slate-950 tabular-nums">
                {formatVital(name, value)}
                {rating ? (
                  <span
                    className="rounded-full px-2 py-0.5 text-xs font-medium"
                    style={{
                      color: RATING_STYLES[rating].color,
                      background: `color-mix(in oklab, ${RATING_STYLES[rating].color} 14%, transparent)`,
                    }}
                  >
                    {RATING_STYLES[rating].label}
                  </span>
                ) : null}
              </p>
              {change ? (
                <p className="text-xs text-slate-500">
                  {change} vs previous period (lower is better)
                </p>
              ) : null}
              {name === "lcp" || name === "inp" || name === "cls" ? (
                summary ? (
                  <RatingBar distribution={summary.distribution[name]} />
                ) : null
              ) : null}
              <p className="mt-auto text-[11px] leading-snug text-slate-400">
                {VITAL_INFO[name].help}
              </p>
            </div>
          );
        })}
      </section>

      <section className="grid gap-4 xl:grid-cols-2">
        <TrafficCard title="By device">
          <VitalsTable rows={data.byDevice} firstColumn="Device" />
        </TrafficCard>
        <TrafficCard
          title="By network"
          description="Connection quality reported by Chrome-based browsers"
        >
          <VitalsTable rows={data.byConnection} firstColumn="Connection" />
        </TrafficCard>
      </section>

      <TrafficCard
        title="By city"
        description="Slow cities usually mean slow mobile networks there"
      >
        <VitalsTable rows={data.byCity} firstColumn="City" />
      </TrafficCard>

      <section className="grid gap-4 xl:grid-cols-2">
        <TrafficCard title="By operating system">
          <VitalsTable rows={data.byOs} firstColumn="OS" />
        </TrafficCard>
        <TrafficCard
          title="By landing page"
          description="The page the visitor loaded first"
        >
          <VitalsTable rows={data.byPage} firstColumn="Page" />
        </TrafficCard>
      </section>
    </div>
  );
}
