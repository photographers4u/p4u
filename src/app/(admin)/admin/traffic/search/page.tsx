import { Ban, Hash, Search, Users } from "lucide-react";
import type { Metadata } from "next";
import { StatTile } from "@/components/admin/dashboard/stat-tile";
import { TrendChart } from "@/components/admin/dashboard/trend-chart";
import {
  formatCount,
  formatDecimal,
  formatRate,
} from "@/components/admin/traffic/format";
import { TrafficCard } from "@/components/admin/traffic/traffic-card";
import { GATED_CONTACT_COLOR } from "@/lib/admin-dashboard-colors";
import type { SearchParamsRecord } from "@/lib/search-params";
import { parseTrafficFilters } from "@/lib/traffic-filters";
import {
  getTrafficSearch,
  getTrafficTotals,
  type TrafficSearch,
} from "@/server/services/admin-site-analytics";

export const metadata: Metadata = { title: "Search demand · Website traffic" };

const dateTime = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Kolkata",
});

type DemandRow = TrafficSearch["locations"][number];

/** Searches per live photographer: high means demand outruns supply. */
function Pressure({ row }: { row: DemandRow }) {
  if (row.supply === null) return <span className="text-slate-400">—</span>;
  if (row.supply === 0) {
    return (
      <span className="rounded-full bg-[color-mix(in_oklab,var(--viz-red)_15%,transparent)] px-2 py-0.5 text-xs font-medium text-[var(--viz-red)]">
        No photographers
      </span>
    );
  }
  return (
    <span className="tabular-nums">
      {formatDecimal(row.searchesPerPhotographer)}
    </span>
  );
}

function DemandTable({
  rows,
  firstColumn,
  emptyText,
}: {
  rows: DemandRow[];
  firstColumn: string;
  emptyText: string;
}) {
  if (rows.length === 0) {
    return <p className="text-sm text-slate-500">{emptyText}</p>;
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[620px] text-sm">
        <thead>
          <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
            <th className="pb-2 font-medium">{firstColumn}</th>
            <th className="pb-2 pl-3 text-right font-medium">Searches</th>
            <th className="pb-2 pl-3 text-right font-medium">Visits</th>
            <th
              className="pb-2 pl-3 text-right font-medium"
              title="Searches that found no photographers"
            >
              No results
            </th>
            <th className="pb-2 pl-3 text-right font-medium">Avg. results</th>
            <th className="pb-2 pl-3 text-right font-medium">
              Live photographers
            </th>
            <th
              className="pb-2 pl-3 text-right font-medium"
              title="Searches per live photographer: high means demand outruns supply"
            >
              Searches / photographer
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={row.label}
              className="border-b border-slate-100 last:border-0"
            >
              <td className="py-2.5 font-medium">{row.label}</td>
              <td className="py-2.5 pl-3 text-right tabular-nums">
                {formatCount(row.searches)}
              </td>
              <td className="py-2.5 pl-3 text-right tabular-nums">
                {formatCount(row.sessions)}
              </td>
              <td className="py-2.5 pl-3 text-right tabular-nums">
                {formatRate(
                  row.searches > 0 ? row.zeroResults / row.searches : null,
                )}
              </td>
              <td className="py-2.5 pl-3 text-right tabular-nums">
                {formatDecimal(row.avgResults, 0)}
              </td>
              <td className="py-2.5 pl-3 text-right tabular-nums">
                {row.supply === null ? "—" : formatCount(row.supply)}
              </td>
              <td className="py-2.5 pl-3 text-right">
                <Pressure row={row} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default async function TrafficSearchPage({
  searchParams,
}: {
  searchParams: Promise<SearchParamsRecord>;
}) {
  const filters = parseTrafficFilters(await searchParams);
  const [data, totals] = await Promise.all([
    getTrafficSearch(filters),
    getTrafficTotals(filters),
  ]);
  const { summary, previousSummary } = data;
  const visits = totals.sessions;

  return (
    <div className="space-y-6">
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile
          icon={Search}
          label="Searches"
          value={formatCount(summary.searches)}
          change={{
            current: summary.searches,
            previous: previousSummary.searches,
          }}
          subtext="New searches or filter changes on the photographer list"
        />
        <StatTile
          icon={Users}
          label="Visits that searched"
          value={formatRate(visits > 0 ? summary.sessions / visits : null)}
          subtext={`${formatCount(summary.sessions)} of ${formatCount(visits)} visits`}
        />
        <StatTile
          icon={Ban}
          label="Searches with no results"
          value={formatRate(
            summary.searches > 0
              ? summary.zeroResults / summary.searches
              : null,
          )}
          subtext={`${formatCount(summary.zeroResults)} searches found nobody: unmet demand`}
          tone="highlight"
        />
        <StatTile
          icon={Hash}
          label="Avg. photographers per search"
          value={formatDecimal(summary.avgResults, 0)}
        />
      </section>

      <TrafficCard title="Searches over time">
        <TrendChart
          data={data.series}
          granularity={data.bucket === "hour" ? "hour" : "day"}
          emptyText="No searches in this range yet"
          series={[
            { key: "searches", label: "Searches", color: "var(--viz-blue)" },
            {
              key: "zeroResults",
              label: "No results",
              color: GATED_CONTACT_COLOR,
            },
          ]}
        />
      </TrafficCard>

      <TrafficCard
        title="Demand by city"
        description="The city chosen in the search filter, against live photographers there. Cities with many searches per photographer, or none at all, are where to recruit next."
      >
        <DemandTable
          rows={data.locations}
          firstColumn="City searched"
          emptyText="No searches in this range yet"
        />
      </TrafficCard>

      <TrafficCard
        title="Demand by speciality"
        description="Specialities picked in the filters, against live photographers offering them."
      >
        <DemandTable
          rows={data.specialities}
          firstColumn="Speciality"
          emptyText="No speciality filters used in this range yet"
        />
      </TrafficCard>

      <section className="grid gap-4 xl:grid-cols-2">
        <TrafficCard
          title="Search terms"
          description="What people typed into the search box"
        >
          {data.terms.length === 0 ? (
            <p className="text-sm text-slate-500">
              No typed searches in this range yet
            </p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                  <th className="pb-2 font-medium">Term</th>
                  <th className="pb-2 pl-3 text-right font-medium">Searches</th>
                  <th className="pb-2 pl-3 text-right font-medium">
                    No results
                  </th>
                  <th className="pb-2 pl-3 text-right font-medium">
                    Searched from
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.terms.map((term) => (
                  <tr
                    key={term.key ?? ""}
                    className="border-b border-slate-100 last:border-0"
                  >
                    <td className="py-2.5 font-medium">{term.key}</td>
                    <td className="py-2.5 pl-3 text-right tabular-nums">
                      {formatCount(term.searches)}
                    </td>
                    <td className="py-2.5 pl-3 text-right tabular-nums">
                      {formatRate(
                        term.searches > 0
                          ? term.zeroResults / term.searches
                          : null,
                      )}
                    </td>
                    <td className="py-2.5 pl-3 text-right text-xs text-slate-500">
                      {term.cities.join(", ") || "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </TrafficCard>

        <TrafficCard
          title="Recent searches with no results"
          description="Exactly what people looked for and didn't find"
        >
          {data.zeroResults.length === 0 ? (
            <p className="text-sm text-slate-500">
              Every search in this range found photographers
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 text-sm">
              {data.zeroResults.map((search) => (
                <li key={search.id} className="py-2.5">
                  <p className="font-medium">
                    {[
                      search.query ? `“${search.query}”` : null,
                      search.specialities.join(", ") || null,
                      search.location ? `in ${search.location}` : null,
                      search.experience ? `${search.experience}+ years` : null,
                    ]
                      .filter(Boolean)
                      .join(" · ") || "Filters only"}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {dateTime.format(new Date(search.createdAt))}
                    {search.visitorCity
                      ? ` · visitor in ${search.visitorCity}`
                      : ""}
                    {search.deviceType ? ` · ${search.deviceType}` : ""}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </TrafficCard>
      </section>
    </div>
  );
}
