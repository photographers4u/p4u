import { CalendarCheck, CalendarClock, Repeat } from "lucide-react";
import type { Metadata } from "next";
import { StatTile } from "@/components/admin/dashboard/stat-tile";
import { formatCount, formatRate } from "@/components/admin/traffic/format";
import { TrafficCard } from "@/components/admin/traffic/traffic-card";
import { CohortTable } from "@/components/admin/traffic/traffic-charts";
import type { SearchParamsRecord } from "@/lib/search-params";
import { parseTrafficFilters } from "@/lib/traffic-filters";
import { getTrafficRetention } from "@/server/services/admin-site-analytics";

export const metadata: Metadata = { title: "Retention · Website traffic" };

export default async function TrafficRetentionPage({
  searchParams,
}: {
  searchParams: Promise<SearchParamsRecord>;
}) {
  const filters = parseTrafficFilters(await searchParams);
  const data = await getTrafficRetention(filters);
  const newVisitors = data.rows.reduce((sum, row) => sum + row.size, 0);

  return (
    <div className="space-y-6">
      <section className="grid gap-4 sm:grid-cols-3">
        <StatTile
          icon={Repeat}
          label="Came back the next week"
          value={formatRate(data.averages[1] ?? null)}
          subtext="Average across weekly cohorts"
          tone="highlight"
        />
        <StatTile
          icon={CalendarClock}
          label="Still visiting after 4 weeks"
          value={formatRate(data.averages[4] ?? null)}
        />
        <StatTile
          icon={CalendarCheck}
          label="New visitors in these 8 weeks"
          value={formatCount(newVisitors)}
        />
      </section>

      <TrafficCard
        title="Weekly cohorts"
        description="New visitors grouped by the week (Monday to Sunday, India time) of their first visit, and the share that visited again in each following week. Covers the 8 weeks up to the end of the selected range; segment filters apply. A visitor is a browser, so someone switching phones counts twice."
      >
        <CohortTable retention={data} />
      </TrafficCard>
    </div>
  );
}
