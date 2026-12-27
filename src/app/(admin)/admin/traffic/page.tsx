import {
  Clock,
  Files,
  Layers,
  LogOut,
  PhoneCall,
  Repeat,
  Smartphone,
  Users,
} from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";
import { DonutChart } from "@/components/admin/dashboard/donut-chart";
import { StatTile } from "@/components/admin/dashboard/stat-tile";
import { TrendChart } from "@/components/admin/dashboard/trend-chart";
import { ChoroplethMap } from "@/components/admin/traffic/choropleth-map";
import {
  formatCount,
  formatDecimal,
  formatDuration,
  formatRate,
} from "@/components/admin/traffic/format";
import { LiveVisitors } from "@/components/admin/traffic/live-visitors";
import { toSlices } from "@/components/admin/traffic/slices";
import { TrackingHealth } from "@/components/admin/traffic/tracking-health";
import { TrafficCard } from "@/components/admin/traffic/traffic-card";
import { WeekHourHeatmap } from "@/components/admin/traffic/traffic-charts";
import {
  TrafficInsights,
  TrafficInsightsSkeleton,
} from "@/components/admin/traffic/traffic-insights";
import {
  SHORT_COLUMNS,
  type TrafficColumn,
  TrafficTable,
} from "@/components/admin/traffic/traffic-table";
import {
  CONTACTS_COLOR,
  TRAFFIC_PAGEVIEWS_COLOR,
  TRAFFIC_SESSIONS_COLOR,
  TRAFFIC_VISITORS_COLOR,
} from "@/lib/admin-dashboard-colors";
import type { SearchParamsRecord } from "@/lib/search-params";
import { parseTrafficFilters } from "@/lib/traffic-filters";
import {
  getTrafficLive,
  getTrafficOverview,
} from "@/server/services/admin-site-analytics";

export const metadata: Metadata = { title: "Website traffic" };

const BASE_PATH = "/admin/traffic";

const COUNTRY_COLUMNS: TrafficColumn[] = [
  { label: "Visits", value: (row) => formatCount(row.sessions) },
  { label: "Avg. time", value: (row) => formatDuration(row.avgEngagedSeconds) },
  { label: "Contact rate", value: (row) => formatRate(row.contactRate) },
];

export default async function TrafficOverviewPage({
  searchParams,
}: {
  searchParams: Promise<SearchParamsRecord>;
}) {
  const filters = parseTrafficFilters(await searchParams);
  const [data, live] = await Promise.all([
    getTrafficOverview(filters),
    getTrafficLive(),
  ]);
  const { totals, previous } = data;

  return (
    <div className="space-y-6">
      <TrafficCard
        title="Right now"
        description="Live activity across the whole site (date and segment filters don't apply)."
      >
        <LiveVisitors initial={live} />
      </TrafficCard>

      <Suspense fallback={null}>
        <TrackingHealth filters={filters} />
      </Suspense>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile
          icon={Users}
          label="Visitors"
          value={formatCount(totals.visitors)}
          change={{ current: totals.visitors, previous: previous.visitors }}
          subtext={`${formatCount(totals.newVisitors)} new · ${formatCount(totals.returningVisitors)} returning`}
        />
        <StatTile
          icon={Layers}
          label="Visits"
          value={formatCount(totals.sessions)}
          change={{ current: totals.sessions, previous: previous.sessions }}
          subtext="A visit ends after 30 minutes of inactivity"
        />
        <StatTile
          icon={Files}
          label="Page views"
          value={formatCount(totals.pageviews)}
          change={{ current: totals.pageviews, previous: previous.pageviews }}
          subtext={`${formatDecimal(totals.pagesPerSession)} per visit${totals.anonymousPageviews ? ` · ${formatCount(totals.anonymousPageviews)} anonymous` : ""}`}
        />
        <StatTile
          icon={Clock}
          label="Avg. time per visit"
          value={formatDuration(totals.avgEngagedSeconds)}
          change={{
            current: totals.avgEngagedSeconds,
            previous: previous.avgEngagedSeconds,
          }}
          subtext="Time the site was on screen"
        />
        <StatTile
          icon={PhoneCall}
          label="Visits that tapped contact"
          value={formatRate(totals.contactRate)}
          change={{
            current: totals.contactIntent,
            previous: previous.contactIntent,
          }}
          subtext={`${formatCount(totals.contactIntent)} visits tapped Call or Email`}
          tone="highlight"
        />
        <StatTile
          icon={LogOut}
          label="Bounce rate"
          value={formatRate(totals.bounceRate)}
          subtext={`Previous period ${formatRate(previous.bounceRate)}`}
        />
        <StatTile
          icon={Repeat}
          label="Sign-ups"
          value={formatCount(totals.signedUp)}
          change={{ current: totals.signedUp, previous: previous.signedUp }}
          subtext="Accounts created during a visit"
        />
        <StatTile
          icon={Smartphone}
          label="On a phone"
          value={formatRate(totals.mobileShare)}
          subtext={`${formatRate(totals.iosShare)} of visits on iPhone or iPad`}
        />
      </section>

      <Suspense fallback={<TrafficInsightsSkeleton />}>
        <TrafficInsights filters={filters} />
      </Suspense>

      <TrafficCard
        title="Traffic over time"
        description={
          data.bucket === "hour"
            ? "Per hour, India time"
            : data.bucket === "week"
              ? "Per week, India time"
              : "Per day, India time"
        }
      >
        <TrendChart
          data={data.series}
          granularity={data.bucket === "hour" ? "hour" : "day"}
          series={[
            {
              key: "visitors",
              label: "Visitors",
              color: TRAFFIC_VISITORS_COLOR,
            },
            { key: "sessions", label: "Visits", color: TRAFFIC_SESSIONS_COLOR },
            {
              key: "pageviews",
              label: "Page views",
              color: TRAFFIC_PAGEVIEWS_COLOR,
            },
            {
              key: "contacts",
              label: "Visits that tapped contact",
              color: CONTACTS_COLOR,
            },
          ]}
        />
      </TrafficCard>

      <TrafficCard
        title="Around the world"
        description={`Countries shaded by visits; bubbles are cities outside India (India's cities are on the map below). ${formatCount(data.world.countryCount)} ${data.world.countryCount === 1 ? "country" : "countries"} · ${formatRate(data.world.internationalShare)} of located visits came from outside India${data.world.unlocatedSessions ? ` · ${formatCount(data.world.unlocatedSessions)} visits couldn't be located` : ""}.`}
      >
        <ChoroplethMap
          width={data.world.width}
          height={data.world.height}
          regions={data.world.regions}
          points={data.world.points}
          regionNoun="countries"
          ariaLabel="World map showing website visits by country and city"
          emptyText="No located visits in this range yet"
          strokeWidth={0.5}
          maxBubble={16}
          listRegions
          attribution={
            <p>
              Countries: Natural Earth. India&apos;s boundary:{" "}
              <a
                href="https://github.com/datameet/maps"
                target="_blank"
                rel="noreferrer"
                className="underline"
              >
                DataMeet
              </a>{" "}
              (CC BY 4.0)
            </p>
          }
        />
      </TrafficCard>

      <section className="grid gap-4 xl:grid-cols-[1.5fr_1fr]">
        <TrafficCard
          title="Where in India"
          description="States shaded by visits; bubbles are cities. Located from each visitor's IP address (city-level)."
        >
          <ChoroplethMap
            width={data.map.width}
            height={data.map.height}
            regions={data.map.regions}
            points={data.map.points}
            regionNoun="states"
            ariaLabel="Map of India showing website visits by state and city"
            emptyText="No visits from India in this range yet"
            attribution={
              <>
                {data.map.unmappedSessions > 0 ? (
                  <p>
                    {formatCount(data.map.unmappedSessions)} visits from India
                    had no state.
                  </p>
                ) : null}
                <p>
                  Boundaries:{" "}
                  <a
                    href="https://github.com/datameet/maps"
                    target="_blank"
                    rel="noreferrer"
                    className="underline"
                  >
                    DataMeet
                  </a>{" "}
                  (CC BY 4.0)
                </p>
              </>
            }
          />
        </TrafficCard>
        <TrafficCard
          title="Top countries"
          description="Click a country to see the whole dashboard for it."
        >
          <TrafficTable
            rows={data.countries}
            firstColumn="Country"
            columns={COUNTRY_COLUMNS}
            filters={filters}
            basePath={BASE_PATH}
          />
        </TrafficCard>
      </section>

      <section className="grid gap-4 xl:grid-cols-[1.5fr_1fr]">
        <TrafficCard
          title="Top cities"
          description="Click a city to see the whole dashboard for it."
        >
          <TrafficTable
            rows={data.topCities}
            firstColumn="City"
            columns={SHORT_COLUMNS}
            filters={filters}
            basePath={BASE_PATH}
          />
        </TrafficCard>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-1">
          <TrafficCard title="Sources">
            <DonutChart data={toSlices(data.channels)} />
          </TrafficCard>
          <TrafficCard title="Devices">
            <DonutChart data={toSlices(data.deviceTypes)} />
          </TrafficCard>
        </div>
      </section>

      <TrafficCard
        title="When people visit"
        description="Visits by day of week and hour"
      >
        <WeekHourHeatmap grid={data.grid} />
      </TrafficCard>
    </div>
  );
}
