import {
  CalendarCheck,
  Clock,
  ExternalLink,
  Eye,
  Inbox,
  LayoutTemplate,
  PhoneCall,
  Users,
} from "lucide-react";
import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { StatTile } from "@/components/admin/dashboard/stat-tile";
import { TrendChart } from "@/components/admin/dashboard/trend-chart";
import {
  formatCount,
  formatDuration,
  formatRate,
} from "@/components/admin/traffic/format";
import { PhotographerPicker } from "@/components/admin/traffic/photographer-picker";
import { TrafficCard } from "@/components/admin/traffic/traffic-card";
import { Badge } from "@/components/ui/badge";
import {
  CONTACTS_COLOR,
  TRAFFIC_PAGEVIEWS_COLOR,
  TRAFFIC_VISITORS_COLOR,
} from "@/lib/admin-dashboard-colors";
import type { SearchParamsRecord } from "@/lib/search-params";
import {
  parseTrafficFilters,
  trafficFiltersQuery,
} from "@/lib/traffic-filters";
import {
  getPhotographerEngagement,
  getPhotographerOptions,
} from "@/server/services/admin-photographer-engagement";

export const metadata: Metadata = {
  title: "Photographer engagement · Website traffic",
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const dateFormatter = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeZone: "Asia/Kolkata",
});
const inr = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});

/** A short ranked list with a proportional bar. */
function CountList({
  rows,
  emptyText,
  unit = "",
}: {
  rows: { label: string; value: number; extra?: string }[];
  emptyText: string;
  unit?: string;
}) {
  if (rows.length === 0) {
    return <p className="text-sm text-slate-500">{emptyText}</p>;
  }
  const max = Math.max(...rows.map((row) => row.value), 1);
  return (
    <ul className="space-y-2.5">
      {rows.map((row) => (
        <li key={row.label} className="text-sm">
          <div className="flex items-center justify-between gap-3">
            <span className="truncate font-medium">{row.label}</span>
            <span className="shrink-0 text-slate-500 tabular-nums">
              {formatCount(row.value)}
              {unit}
              {row.extra ? ` · ${row.extra}` : ""}
            </span>
          </div>
          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-[var(--viz-blue)] opacity-70"
              style={{ width: `${Math.max(2, (row.value / max) * 100)}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

export default async function PhotographerEngagementPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<SearchParamsRecord>;
}) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const filters = parseTrafficFilters(await searchParams);
  const [data, options] = await Promise.all([
    getPhotographerEngagement(filters, id),
    getPhotographerOptions(),
  ]);
  if (!data) notFound();

  const { row, previous } = data;
  const change = (pick: (r: typeof row) => number) => ({
    current: pick(row),
    previous: previous ? pick(previous) : 0,
  });
  const backHref = `/admin/traffic/photographers${trafficFiltersQuery(filters)}`;

  const funnel = [
    { label: "Unique profile visitors", value: row.visitors },
    {
      label: "Tapped Call or Email",
      value: Math.min(
        row.visitors,
        Math.round((row.contactRate ?? 0) * row.visitors),
      ),
    },
    { label: "Enquiries via P4U", value: row.p4uEnquiries },
    { label: "Booked (all channels)", value: row.booked },
  ];
  const funnelTop = Math.max(funnel[0]?.value ?? 0, 1);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link
            href={backHref as Route}
            className="text-xs text-slate-500 hover:text-slate-900"
          >
            ← All photographers
          </Link>
          <h2 className="mt-1 flex flex-wrap items-center gap-2 text-lg font-semibold text-slate-950">
            {row.name}
            {row.isPublished ? null : <Badge variant="outline">Hidden</Badge>}
          </h2>
          <p className="mt-0.5 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-500">
            <span>{row.city ?? "No city"}</span>
            {row.slug ? (
              <a
                href={`/p/${row.slug}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 hover:text-slate-900"
              >
                Public profile <ExternalLink className="size-3" aria-hidden />
              </a>
            ) : null}
            {data.studio?.landingSlug ? (
              <a
                href={`/book/${data.studio.landingSlug}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 hover:text-slate-900"
              >
                Booking page <ExternalLink className="size-3" aria-hidden />
              </a>
            ) : null}
            <Link
              href={`/admin/photographer/${row.photographerId}` as Route}
              className="hover:text-slate-900"
            >
              Admin record
            </Link>
          </p>
        </div>
        <PhotographerPicker options={options} selectedId={row.photographerId} />
      </div>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile
          icon={Eye}
          label="Profile views"
          value={formatCount(row.views)}
          change={change((r) => r.views)}
          subtext={`${formatCount(row.legacyViews)} server-counted page loads`}
        />
        <StatTile
          icon={Users}
          label="Unique visitors"
          value={formatCount(row.visitors)}
          change={change((r) => r.visitors)}
        />
        <StatTile
          icon={Clock}
          label="Avg. time on profile"
          value={formatDuration(row.avgSecondsOnProfile)}
        />
        <StatTile
          icon={PhoneCall}
          label="Call / Email taps"
          value={formatCount(row.contactClicks)}
          change={change((r) => r.contactClicks)}
          subtext={`${row.calls} call · ${row.emails} email · ${row.gated} stopped at sign-in · ${formatRate(row.contactRate)} of visitors`}
        />
        <StatTile
          icon={Inbox}
          label="Enquiries via P4U"
          value={formatCount(row.p4uEnquiries)}
          change={change((r) => r.p4uEnquiries)}
          subtext={`${row.profileEnquiries} enquiry form · ${row.callLeads} signed-in calls · ${formatRate(row.enquiryRate)} of visitors`}
          tone="highlight"
        />
        <StatTile
          icon={LayoutTemplate}
          label="Booking page visits"
          value={formatCount(row.landingVisits)}
          change={change((r) => r.landingVisits)}
          subtext={`${formatCount(row.landingEnquiries)} enquiries · ${formatRate(row.landingConversion)} converted`}
        />
        <StatTile
          icon={Inbox}
          label="All enquiries"
          value={formatCount(row.totalEnquiries)}
          change={change((r) => r.totalEnquiries)}
          subtext="Every channel, including ones the studio added"
        />
        <StatTile
          icon={CalendarCheck}
          label="Booked"
          value={formatCount(row.booked)}
          change={change((r) => r.booked)}
          subtext={`${formatRate(row.totalEnquiries ? row.booked / row.totalEnquiries : null)} of enquiries`}
        />
      </section>

      <section className="grid gap-4 xl:grid-cols-[1.6fr_1fr]">
        <TrafficCard title="Over time">
          <TrendChart
            data={data.series}
            granularity={data.bucket === "hour" ? "hour" : "day"}
            emptyText="No activity in this range yet"
            series={[
              {
                key: "views",
                label: "Profile views",
                color: TRAFFIC_VISITORS_COLOR,
              },
              {
                key: "contacts",
                label: "Call / Email taps",
                color: CONTACTS_COLOR,
              },
              {
                key: "enquiries",
                label: "Enquiries",
                color: TRAFFIC_PAGEVIEWS_COLOR,
              },
            ]}
          />
        </TrafficCard>
        <TrafficCard
          title="From view to booking"
          description="Booked counts every channel; the rest are P4U only."
        >
          <ol className="space-y-3">
            {funnel.map((step) => (
              <li key={step.label}>
                <div className="mb-1 flex justify-between text-sm">
                  <span className="font-medium">{step.label}</span>
                  <span className="tabular-nums">
                    {formatCount(step.value)}
                  </span>
                </div>
                <div className="h-6 overflow-hidden rounded bg-slate-100">
                  <div
                    className="h-full rounded bg-[var(--viz-blue)]"
                    style={{
                      width: `${Math.max(step.value > 0 ? 2 : 0, (step.value / funnelTop) * 100)}%`,
                    }}
                  />
                </div>
              </li>
            ))}
          </ol>
        </TrafficCard>
      </section>

      <h3 className="pt-2 text-base font-semibold text-slate-950">
        Who views this profile
      </h3>
      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <TrafficCard title="Cities">
          <CountList
            rows={data.viewers.cities.map((item) => ({
              label: item.label,
              value: item.views,
              extra: item.contacts ? `${item.contacts} taps` : undefined,
            }))}
            emptyText="No views yet"
          />
        </TrafficCard>
        <TrafficCard title="Countries">
          <CountList
            rows={data.viewers.countries.map((item) => ({
              label: item.label,
              value: item.views,
            }))}
            emptyText="No views yet"
          />
        </TrafficCard>
        <TrafficCard title="How they found the profile">
          <CountList
            rows={data.viewers.channels.map((item) => ({
              label: item.label,
              value: item.views,
            }))}
            emptyText="No views yet"
          />
          {data.viewers.referrers.length > 0 ? (
            <p className="mt-4 text-xs text-slate-500">
              Websites:{" "}
              {data.viewers.referrers
                .map((item) => `${item.label} (${item.views})`)
                .join(", ")}
            </p>
          ) : null}
        </TrafficCard>
        <TrafficCard title="Devices">
          <CountList
            rows={data.viewers.devices.map((item) => ({
              label: item.label,
              value: item.views,
            }))}
            emptyText="No views yet"
          />
        </TrafficCard>
        <TrafficCard title="Operating systems">
          <CountList
            rows={data.viewers.operatingSystems.map((item) => ({
              label: item.label,
              value: item.views,
            }))}
            emptyText="No views yet"
          />
        </TrafficCard>
        <TrafficCard
          title="Where the visit started"
          description="The first page of visits that reached this profile"
        >
          <CountList
            rows={data.viewers.entryPaths.map((item) => ({
              label: item.path,
              value: item.sessions,
            }))}
            emptyText="No views yet"
          />
        </TrafficCard>
      </section>

      <h3 className="pt-2 text-base font-semibold text-slate-950">
        Enquiries
        {data.studio ? (
          <span className="ml-2 text-sm font-normal text-slate-500">
            in {data.studio.name}
          </span>
        ) : null}
      </h3>
      {data.studio ? (
        <>
          <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <TrafficCard title="How they arrived">
              <CountList
                rows={data.enquiries.byChannel.map((item) => ({
                  label: item.label,
                  value: item.count,
                }))}
                emptyText="No enquiries in this range"
              />
            </TrafficCard>
            <TrafficCard title="Status">
              <CountList
                rows={data.enquiries.byStatus.map((item) => ({
                  label: item.label,
                  value: item.count,
                }))}
                emptyText="No enquiries in this range"
              />
            </TrafficCard>
            <TrafficCard title="Source">
              <CountList
                rows={data.enquiries.bySource.map((item) => ({
                  label: item.label,
                  value: item.count,
                }))}
                emptyText="No enquiries in this range"
              />
            </TrafficCard>
            <TrafficCard title="Shoot type">
              <CountList
                rows={data.enquiries.byShootType.map((item) => ({
                  label: item.label,
                  value: item.count,
                }))}
                emptyText="No enquiries in this range"
              />
            </TrafficCard>
          </section>

          <TrafficCard title="Recent enquiries">
            {data.enquiries.recent.length === 0 ? (
              <p className="text-sm text-slate-500">
                No enquiries in this range
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                      <th className="pb-2 font-medium">Received</th>
                      <th className="pb-2 font-medium">Client</th>
                      <th className="pb-2 font-medium">Shoot</th>
                      <th className="pb-2 font-medium">Event date</th>
                      <th className="pb-2 text-right font-medium">Budget</th>
                      <th className="pb-2 pl-3 font-medium">Came from</th>
                      <th className="pb-2 pl-3 font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.enquiries.recent.map((enquiry) => (
                      <tr
                        key={enquiry.id}
                        className="border-b border-slate-100 last:border-0"
                      >
                        <td className="py-2.5 whitespace-nowrap text-slate-600">
                          {dateFormatter.format(new Date(enquiry.receivedAt))}
                        </td>
                        <td className="py-2.5 font-medium">{enquiry.name}</td>
                        <td className="py-2.5 text-slate-600">
                          {enquiry.shootType ?? "—"}
                          {enquiry.venue ? (
                            <span className="block text-xs text-slate-400">
                              {enquiry.venue}
                            </span>
                          ) : null}
                        </td>
                        <td className="py-2.5 whitespace-nowrap text-slate-600">
                          {enquiry.eventDate
                            ? dateFormatter.format(new Date(enquiry.eventDate))
                            : "—"}
                        </td>
                        <td className="py-2.5 text-right whitespace-nowrap tabular-nums">
                          {enquiry.budget ? inr.format(enquiry.budget) : "—"}
                        </td>
                        <td className="py-2.5 pl-3 text-xs text-slate-600">
                          {enquiry.channel}
                          <span className="block text-slate-400">
                            {enquiry.source}
                            {enquiry.campaign ? ` · ${enquiry.campaign}` : ""}
                          </span>
                        </td>
                        <td className="py-2.5 pl-3">
                          <Badge variant="outline">{enquiry.status}</Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </TrafficCard>

          <h3 className="pt-2 text-base font-semibold text-slate-950">
            Booking page{" "}
            {data.studio.landingSlug ? (
              <span className="font-mono text-sm font-normal text-slate-500">
                /book/{data.studio.landingSlug}
              </span>
            ) : null}
          </h3>
          {data.studio.landingSlug ? (
            <section className="grid gap-4 md:grid-cols-3">
              <TrafficCard
                title="Visits by source"
                description="From the ?src= and ?c= tags on shared links"
              >
                <CountList
                  rows={data.landing.sources.map((item) => ({
                    label: item.label,
                    value: item.visits,
                  }))}
                  emptyText="No booking page visits in this range"
                />
              </TrafficCard>
              <TrafficCard title="Visitor cities">
                <CountList
                  rows={data.landing.cities.map((item) => ({
                    label: item.label,
                    value: item.views,
                  }))}
                  emptyText="No located visits yet"
                />
              </TrafficCard>
              <TrafficCard title="Visitor devices">
                <CountList
                  rows={data.landing.devices.map((item) => ({
                    label: item.label,
                    value: item.views,
                  }))}
                  emptyText="No visits yet"
                />
              </TrafficCard>
            </section>
          ) : (
            <p className="text-sm text-slate-500">
              This photographer hasn&apos;t set up a booking page yet.
            </p>
          )}
        </>
      ) : (
        <p className="text-sm text-slate-500">
          This photographer doesn&apos;t have a P4U Studio yet, so there are no
          enquiries to show.
        </p>
      )}
    </div>
  );
}
