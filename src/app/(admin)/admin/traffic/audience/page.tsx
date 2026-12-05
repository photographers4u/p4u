import type { Metadata } from "next";
import {
  DonutChart,
  type DonutChartSlice,
} from "@/components/admin/dashboard/donut-chart";
import {
  formatCount,
  formatDuration,
  formatRate,
} from "@/components/admin/traffic/format";
import { toSlices } from "@/components/admin/traffic/slices";
import { TrafficCard } from "@/components/admin/traffic/traffic-card";
import {
  SHORT_COLUMNS,
  TrafficTable,
  VISIT_COLUMNS,
} from "@/components/admin/traffic/traffic-table";
import {
  ANDROID_COLOR,
  IOS_COLOR,
  OTHER_BUCKET_COLOR,
} from "@/lib/admin-dashboard-colors";
import type { SearchParamsRecord } from "@/lib/search-params";
import { parseTrafficFilters } from "@/lib/traffic-filters";
import { getTrafficAudience } from "@/server/services/admin-site-analytics";

export const metadata: Metadata = { title: "Audience · Website traffic" };

const BASE_PATH = "/admin/traffic/audience";

function SectionHeading({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <div className="pt-2">
      <h2 className="text-base font-semibold text-slate-950">{title}</h2>
      <p className="mt-0.5 text-sm text-slate-500">{description}</p>
    </div>
  );
}

function ShareList({
  rows,
  emptyText,
}: {
  rows: { version: string; sessions: number; share: number }[];
  emptyText: string;
}) {
  if (rows.length === 0) {
    return <p className="text-sm text-slate-500">{emptyText}</p>;
  }
  return (
    <ul className="space-y-2.5">
      {rows.map((row) => (
        <li key={row.version} className="text-sm">
          <div className="flex items-center justify-between gap-3">
            <span className="font-medium">{row.version}</span>
            <span className="text-slate-500 tabular-nums">
              {formatRate(row.share)} · {formatCount(row.sessions)}
            </span>
          </div>
          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-slate-400"
              style={{ width: `${Math.max(2, row.share * 100)}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

export default async function TrafficAudiencePage({
  searchParams,
}: {
  searchParams: Promise<SearchParamsRecord>;
}) {
  const filters = parseTrafficFilters(await searchParams);
  const data = await getTrafficAudience(filters);
  const { app } = data;
  const table = { filters, basePath: BASE_PATH };

  const appSlices: DonutChartSlice[] = [
    {
      key: "ios",
      label: "iPhone & iPad",
      value: app.iosSessions,
      color: IOS_COLOR,
    },
    {
      key: "android",
      label: "Android",
      value: app.androidSessions,
      color: ANDROID_COLOR,
    },
    {
      key: "other",
      label: "Other",
      value: Math.max(
        0,
        app.handheldSessions - app.iosSessions - app.androidSessions,
      ),
      color: OTHER_BUCKET_COLOR,
    },
  ];
  const iosShare =
    app.handheldSessions > 0 ? app.iosSessions / app.handheldSessions : null;

  return (
    <div className="space-y-6">
      <SectionHeading
        title="Locations"
        description="From each visitor's IP address at the start of a visit (city-level). Long visits, low bounce and a high contact rate mean the site works well there."
      />

      <TrafficCard title="Cities">
        <TrafficTable
          rows={data.cities}
          firstColumn="City"
          columns={VISIT_COLUMNS}
          {...table}
        />
      </TrafficCard>

      <section className="grid gap-4 xl:grid-cols-2">
        <TrafficCard title="States and regions">
          <TrafficTable
            rows={data.regions}
            firstColumn="State"
            columns={SHORT_COLUMNS}
            {...table}
          />
        </TrafficCard>
        <TrafficCard
          title="Localities"
          description={`From visitors who tapped "Use my location" (${formatCount(data.locatedSessions)} visits), rounded to about 1 km.`}
        >
          <TrafficTable
            rows={data.localities}
            firstColumn="Locality"
            columns={SHORT_COLUMNS}
            emptyText="No visitor has shared their location in this range yet"
            {...table}
          />
        </TrafficCard>
      </section>

      <TrafficCard
        title="Countries"
        description="Click a country to filter the whole dashboard by it."
      >
        <TrafficTable
          rows={data.countries}
          firstColumn="Country"
          columns={VISIT_COLUMNS}
          {...table}
        />
      </TrafficCard>

      <TrafficCard
        title="Cities outside India"
        description="International visits, for example the Indian diaspora planning weddings back home."
      >
        <TrafficTable
          rows={data.internationalCities}
          firstColumn="City"
          columns={SHORT_COLUMNS}
          emptyText="No visits from outside India in this range yet"
          {...table}
        />
      </TrafficCard>

      <SectionHeading
        title="Devices"
        description="Apple hides iPhone and iPad models from websites, so they are estimated from screen size. Android models are exact in Chrome-based browsers."
      />

      <section className="grid gap-4 lg:grid-cols-[1fr_1.4fr]">
        <TrafficCard title="Device type">
          <DonutChart data={toSlices(data.deviceTypes)} />
        </TrafficCard>
        <TrafficCard title="Operating systems">
          <TrafficTable
            rows={data.operatingSystems}
            firstColumn="OS"
            columns={SHORT_COLUMNS}
            {...table}
          />
        </TrafficCard>
      </section>

      <TrafficCard
        title="Mobile app opportunity"
        description="Phone and tablet visits by platform, and the OS versions in use (for choosing the minimum version an app should support)."
      >
        <div className="grid gap-8 lg:grid-cols-3">
          <div>
            <DonutChart data={appSlices} />
            <p className="mt-3 text-center text-sm text-slate-600">
              <strong className="font-semibold text-slate-950">
                {formatRate(iosShare)}
              </strong>{" "}
              of phone and tablet visits are on iPhone or iPad
            </p>
          </div>
          <div>
            <h3 className="mb-3 text-sm font-semibold">
              iOS / iPadOS versions
            </h3>
            <ShareList
              rows={app.iosVersions}
              emptyText="No iPhone or iPad visits yet"
            />
          </div>
          <div>
            <h3 className="mb-3 text-sm font-semibold">Android versions</h3>
            <ShareList
              rows={app.androidVersions}
              emptyText="No Android visits yet"
            />
          </div>
        </div>
      </TrafficCard>

      <TrafficCard
        title="Phone and tablet models"
        description="Apple models that share a screen size are listed together."
      >
        <TrafficTable
          rows={data.models}
          firstColumn="Model"
          columns={SHORT_COLUMNS}
          {...table}
        />
      </TrafficCard>

      <section className="grid gap-4 xl:grid-cols-2">
        <TrafficCard title="Browsers">
          <TrafficTable
            rows={data.browsers}
            firstColumn="Browser"
            columns={SHORT_COLUMNS}
            {...table}
          />
        </TrafficCard>
        <TrafficCard
          title="Network"
          description="Connection quality reported by Chrome-based browsers"
        >
          <TrafficTable
            rows={data.connections}
            firstColumn="Connection"
            columns={SHORT_COLUMNS}
            {...table}
          />
        </TrafficCard>
      </section>

      <SectionHeading
        title="Sources"
        description="The website or campaign that brought each visit."
      />

      <section className="grid gap-4 lg:grid-cols-[1fr_1.4fr]">
        <TrafficCard title="Channels">
          <DonutChart data={toSlices(data.channels)} />
        </TrafficCard>
        <TrafficCard title="Referring websites">
          <TrafficTable
            rows={data.referrers}
            firstColumn="Website"
            columns={SHORT_COLUMNS}
            emptyText="No visits from other websites in this range"
            {...table}
          />
        </TrafficCard>
      </section>

      <TrafficCard
        title="Campaigns"
        description="Links tagged with utm_source, utm_medium or utm_campaign"
      >
        <TrafficTable
          rows={data.campaigns}
          firstColumn="Campaign"
          columns={SHORT_COLUMNS}
          emptyText="No tagged campaign links were used in this range"
          {...table}
        />
      </TrafficCard>

      <SectionHeading
        title="Pages"
        description="Which pages hold attention and which lose people."
      />

      <TrafficCard title="Top pages">
        {data.pages.length === 0 ? (
          <p className="text-sm text-slate-500">
            No page views in this range yet
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                  <th className="pb-2 font-medium">Page</th>
                  <th className="pb-2 pl-3 text-right font-medium">Views</th>
                  <th className="pb-2 pl-3 text-right font-medium">Visitors</th>
                  <th className="pb-2 pl-3 text-right font-medium">
                    Entrances
                  </th>
                  <th
                    className="pb-2 pl-3 text-right font-medium"
                    title="Share of views after which the visit ended"
                  >
                    Exit rate
                  </th>
                  <th className="pb-2 pl-3 text-right font-medium">
                    Avg. time on page
                  </th>
                  <th className="pb-2 pl-3 text-right font-medium">
                    On mobile
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.pages.map((page) => (
                  <tr
                    key={page.path}
                    className="border-b border-slate-100 last:border-0"
                  >
                    <td className="max-w-[320px] truncate py-2.5 font-mono text-xs">
                      {page.path}
                    </td>
                    <td className="py-2.5 pl-3 text-right tabular-nums">
                      {formatCount(page.views)}
                    </td>
                    <td className="py-2.5 pl-3 text-right tabular-nums">
                      {formatCount(page.visitors)}
                    </td>
                    <td className="py-2.5 pl-3 text-right tabular-nums">
                      {formatCount(page.entrances)}
                    </td>
                    <td className="py-2.5 pl-3 text-right tabular-nums">
                      {formatRate(page.exitRate)}
                    </td>
                    <td className="py-2.5 pl-3 text-right tabular-nums">
                      {formatDuration(page.avgEngagedSeconds)}
                    </td>
                    <td className="py-2.5 pl-3 text-right text-slate-500 tabular-nums">
                      {formatRate(
                        page.views > 0 ? page.mobileViews / page.views : null,
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </TrafficCard>
    </div>
  );
}
