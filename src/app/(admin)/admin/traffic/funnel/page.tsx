import { LockKeyhole, UserPlus } from "lucide-react";
import type { Metadata } from "next";
import { StatTile } from "@/components/admin/dashboard/stat-tile";
import { formatCount, formatRate } from "@/components/admin/traffic/format";
import { TrafficCard } from "@/components/admin/traffic/traffic-card";
import { FunnelChart } from "@/components/admin/traffic/traffic-charts";
import {
  FUNNEL_COLUMNS,
  TrafficTable,
} from "@/components/admin/traffic/traffic-table";
import type { SearchParamsRecord } from "@/lib/search-params";
import { parseTrafficFilters } from "@/lib/traffic-filters";
import { getTrafficFunnel } from "@/server/services/admin-site-analytics";

export const metadata: Metadata = { title: "Funnel · Website traffic" };

const BASE_PATH = "/admin/traffic/funnel";

export default async function TrafficFunnelPage({
  searchParams,
}: {
  searchParams: Promise<SearchParamsRecord>;
}) {
  const filters = parseTrafficFilters(await searchParams);
  const data = await getTrafficFunnel(filters);
  const table = { filters, basePath: BASE_PATH, columns: FUNNEL_COLUMNS };
  const visits = data.steps[0]?.value ?? 0;
  const intent = data.steps[3]?.value ?? 0;

  return (
    <div className="space-y-6">
      <section className="grid gap-4 xl:grid-cols-[1.6fr_1fr]">
        <TrafficCard
          title="From visit to contact"
          description="Share of visits that reached each step. A visit can skip steps (for example, opening a profile from Google without searching)."
        >
          <FunnelChart funnel={data} />
        </TrafficCard>
        <div className="grid content-start gap-4">
          <StatTile
            icon={LockKeyhole}
            label="Stopped at sign-in"
            value={formatCount(data.gatedSessions)}
            subtext={`${formatRate(intent > 0 ? data.gatedSessions / intent : null)} of visits that tapped Call or Email weren't signed in and were asked to sign in first`}
            tone="highlight"
          />
          <StatTile
            icon={UserPlus}
            label="Sign-ups"
            value={formatCount(data.signedUp)}
            change={{
              current: data.signedUp,
              previous: data.previousSignedUp,
            }}
            subtext={`${formatRate(visits > 0 ? data.signedUp / visits : null)} of visits created an account`}
          />
        </div>
      </section>

      <TrafficCard
        title="Funnel by city"
        description="Where visitors turn into enquiries, and where they drop off. Click a city to filter."
      >
        <TrafficTable rows={data.byCity} firstColumn="City" {...table} />
      </TrafficCard>

      <section className="grid gap-4 xl:grid-cols-2">
        <TrafficCard title="Funnel by device">
          <TrafficTable rows={data.byDevice} firstColumn="Device" {...table} />
        </TrafficCard>
        <TrafficCard title="Funnel by source">
          <TrafficTable rows={data.byChannel} firstColumn="Source" {...table} />
        </TrafficCard>
      </section>

      <section className="grid gap-4 xl:grid-cols-2">
        <TrafficCard title="Funnel by operating system">
          <TrafficTable rows={data.byOs} firstColumn="OS" {...table} />
        </TrafficCard>
        <TrafficCard
          title="Funnel by landing page"
          description="The first page of the visit"
        >
          <TrafficTable
            rows={data.byEntry}
            firstColumn="Landing page"
            {...table}
          />
        </TrafficCard>
      </section>
    </div>
  );
}
