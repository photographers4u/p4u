import type { Metadata } from "next";
import {
  formatCount,
  formatDuration,
  formatRate,
} from "@/components/admin/traffic/format";
import { TrafficCard } from "@/components/admin/traffic/traffic-card";
import type { SearchParamsRecord } from "@/lib/search-params";
import { parseTrafficFilters } from "@/lib/traffic-filters";
import { getTrafficJourneys } from "@/server/services/admin-journeys";

export const metadata: Metadata = { title: "Journeys · Website traffic" };

export default async function TrafficJourneysPage({
  searchParams,
}: {
  searchParams: Promise<SearchParamsRecord>;
}) {
  const data = await getTrafficJourneys(
    parseTrafficFilters(await searchParams),
  );

  if (data.pages.length === 0) {
    return (
      <TrafficCard title="Where people go">
        <p className="text-sm text-slate-500">No visits in this range yet</p>
      </TrafficCard>
    );
  }

  return (
    <div className="space-y-6">
      <TrafficCard
        title="Where visits end"
        description="The last page people saw before leaving, as a share of all visits."
      >
        <ol className="space-y-3">
          {data.exits
            .filter((row) => row.exits > 0)
            .map((row) => {
              const share = row.exits / data.totalExits;
              return (
                <li key={row.page} className="text-sm">
                  <div className="mb-1 flex justify-between gap-4">
                    <span className="truncate font-medium">{row.page}</span>
                    <span className="shrink-0 text-slate-600 tabular-nums">
                      {formatCount(row.exits)} · {formatRate(share)}
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded bg-slate-100">
                    <div
                      className="h-full rounded bg-[var(--viz-red)]"
                      style={{ width: `${share * 100}%` }}
                    />
                  </div>
                </li>
              );
            })}
        </ol>
      </TrafficCard>

      <TrafficCard
        title="Where people go from each page"
        description="Similar pages are grouped, for example every photographer profile. A high “Left” share on a page meant to lead somewhere is where people get stuck."
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                <th className="pb-2 font-medium">Page</th>
                <th className="pb-2 pl-3 text-right font-medium">Views</th>
                <th className="pb-2 pl-3 text-right font-medium">Avg. time</th>
                <th className="pb-2 pl-3 text-right font-medium">Left</th>
                <th className="pb-2 pl-6 font-medium">Went next to</th>
              </tr>
            </thead>
            <tbody>
              {data.pages.map((row) => (
                <tr
                  key={row.page}
                  className="border-b border-slate-100 align-top last:border-0"
                >
                  <td className="py-2.5 pr-3 font-medium">{row.page}</td>
                  <td className="py-2.5 pl-3 text-right tabular-nums">
                    {formatCount(row.views)}
                  </td>
                  <td className="py-2.5 pl-3 text-right tabular-nums">
                    {formatDuration(row.avgSeconds)}
                  </td>
                  <td className="py-2.5 pl-3 text-right tabular-nums">
                    {formatRate(row.exitRate)}
                  </td>
                  <td className="py-2.5 pl-6 text-slate-600">
                    {row.next
                      .map(
                        (next) => `${next.page} (${formatCount(next.views)})`,
                      )
                      .join(", ") || "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </TrafficCard>
    </div>
  );
}
