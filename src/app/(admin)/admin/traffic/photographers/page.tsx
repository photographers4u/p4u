import {
  ArrowDown,
  CalendarCheck,
  Eye,
  EyeOff,
  Inbox,
  LayoutTemplate,
  PhoneCall,
  Users,
} from "lucide-react";
import type { Metadata, Route } from "next";
import Link from "next/link";
import { StatTile } from "@/components/admin/dashboard/stat-tile";
import {
  formatCount,
  formatDuration,
  formatRate,
} from "@/components/admin/traffic/format";
import { PhotographerPicker } from "@/components/admin/traffic/photographer-picker";
import { TrafficCard } from "@/components/admin/traffic/traffic-card";
import { Badge } from "@/components/ui/badge";
import {
  getSearchParamFirstValue,
  type SearchParamsRecord,
} from "@/lib/search-params";
import {
  parseTrafficFilters,
  type TrafficFilters,
  trafficFiltersQuery,
} from "@/lib/traffic-filters";
import { cn } from "@/lib/utils";
import {
  getPhotographerLeaderboard,
  getPhotographerOptions,
  LEADERBOARD_SORTS,
  type LeaderboardSort,
} from "@/server/services/admin-photographer-engagement";

export const metadata: Metadata = { title: "Photographers · Website traffic" };

const BASE_PATH = "/admin/traffic/photographers";

function withParams(
  filters: TrafficFilters,
  extra: Record<string, string | null>,
) {
  const params = new URLSearchParams(trafficFiltersQuery(filters).slice(1));
  for (const [key, value] of Object.entries(extra)) {
    if (value) params.set(key, value);
  }
  const query = params.toString();
  return query ? `?${query}` : "";
}

function SortHeader({
  label,
  sort,
  active,
  filters,
  query,
  hint,
}: {
  label: string;
  sort: LeaderboardSort;
  active: LeaderboardSort;
  filters: TrafficFilters;
  query: string;
  hint?: string;
}) {
  const isActive = sort === active;
  return (
    <th
      className="pb-2 pl-3 text-right font-medium whitespace-nowrap"
      title={hint}
    >
      <Link
        href={
          `${BASE_PATH}${withParams(filters, { sort: sort === "views" ? null : sort, q: query || null })}` as Route
        }
        scroll={false}
        className={cn(
          "inline-flex items-center gap-1 hover:text-slate-900",
          isActive && "text-slate-900",
        )}
      >
        {label}
        {isActive ? <ArrowDown className="size-3" aria-hidden /> : null}
      </Link>
    </th>
  );
}

export default async function TrafficPhotographersPage({
  searchParams,
}: {
  searchParams: Promise<SearchParamsRecord>;
}) {
  const params = await searchParams;
  const filters = parseTrafficFilters(params);
  const rawSort = getSearchParamFirstValue(params.sort);
  const sort: LeaderboardSort = (
    LEADERBOARD_SORTS as readonly string[]
  ).includes(rawSort ?? "")
    ? (rawSort as LeaderboardSort)
    : "views";
  const query = getSearchParamFirstValue(params.q)?.trim().slice(0, 80) ?? "";

  const [data, options] = await Promise.all([
    getPhotographerLeaderboard(filters, { sort, query }),
    getPhotographerOptions(),
  ]);
  const { totals } = data;
  const headerProps = { active: sort, filters, query };
  const detailQuery = trafficFiltersQuery(filters);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PhotographerPicker options={options} />
        <form
          action={BASE_PATH}
          className="flex items-center gap-2"
          aria-label="Filter the leaderboard"
        >
          {Object.entries(
            Object.fromEntries(
              new URLSearchParams(trafficFiltersQuery(filters).slice(1)),
            ),
          ).map(([key, value]) => (
            <input key={key} type="hidden" name={key} value={value} />
          ))}
          {sort !== "views" ? (
            <input type="hidden" name="sort" value={sort} />
          ) : null}
          <input
            type="search"
            name="q"
            defaultValue={query}
            placeholder="Filter by name or city"
            className="h-9 w-56 rounded-md border border-slate-200 bg-white px-3 text-sm"
          />
          <button
            type="submit"
            className="h-9 rounded-md bg-slate-900 px-3 text-sm font-medium text-white hover:bg-slate-700"
          >
            Filter
          </button>
        </form>
      </div>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile
          icon={Eye}
          label="Profile views"
          value={formatCount(totals.views)}
          subtext={`${formatCount(totals.visitors)} unique visitors · ${formatCount(totals.photographersViewed)} photographers viewed`}
        />
        <StatTile
          icon={PhoneCall}
          label="Call / Email taps"
          value={formatCount(totals.contactClicks)}
          subtext={`${formatCount(totals.gated)} stopped at sign-in`}
        />
        <StatTile
          icon={Inbox}
          label="Enquiries via P4U"
          value={formatCount(totals.p4uEnquiries)}
          subtext="Profile enquiry form + signed-in Call taps"
          tone="highlight"
        />
        <StatTile
          icon={LayoutTemplate}
          label="Booking page"
          value={formatCount(totals.landingVisits)}
          subtext={`${formatCount(totals.landingEnquiries)} enquiries (${formatRate(totals.landingVisits ? totals.landingEnquiries / totals.landingVisits : null)} of visits)`}
        />
        <StatTile
          icon={CalendarCheck}
          label="Booked"
          value={formatCount(totals.booked)}
          subtext="Enquiries in this range now marked booked"
        />
        <StatTile
          icon={Users}
          label="Unique profile visitors"
          value={formatCount(totals.visitors)}
        />
        <StatTile
          icon={EyeOff}
          label="Live profiles with no views"
          value={formatCount(totals.publishedWithoutViews)}
          subtext={`of ${formatCount(totals.publishedCount)} live profiles`}
        />
        <StatTile
          icon={Eye}
          label="Server-counted loads"
          value={formatCount(totals.legacyViews)}
          subtext="Older method: every profile page load"
        />
      </section>

      <TrafficCard
        title="Photographer leaderboard"
        description={
          <>
            {query
              ? `${formatCount(data.matchingCount)} photographers match “${query}”. `
              : null}
            Profile views are counted in the visitor&apos;s browser (no bots,
            prefetches or the photographer&apos;s own visits); the grey number
            under it is the older server count. Enquiries and booking-page
            numbers follow the date range only, not the location or device
            filters. Click a column to sort, or a name for the full breakdown.
          </>
        }
      >
        {data.rows.length === 0 ? (
          <p className="text-sm text-slate-500">
            No photographer activity in this range yet. Profile views appear
            here as soon as people open profiles.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1080px] text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                  <th className="w-8 pb-2 font-medium">#</th>
                  <th className="pb-2 font-medium">Photographer</th>
                  <SortHeader
                    label="Profile views"
                    sort="views"
                    {...headerProps}
                  />
                  <SortHeader
                    label="Visitors"
                    sort="visitors"
                    hint="Unique people who opened the profile"
                    {...headerProps}
                  />
                  <th className="pb-2 pl-3 text-right font-medium whitespace-nowrap">
                    Avg. time
                  </th>
                  <SortHeader
                    label="Call / Email"
                    sort="contacts"
                    hint="Taps on Call or Email (signed in or not)"
                    {...headerProps}
                  />
                  <th
                    className="pb-2 pl-3 text-right font-medium whitespace-nowrap"
                    title="Share of profile visitors who tapped Call or Email"
                  >
                    Contact rate
                  </th>
                  <SortHeader
                    label="P4U enquiries"
                    sort="enquiries"
                    hint="Profile enquiry form + signed-in Call taps logged as leads"
                    {...headerProps}
                  />
                  <SortHeader
                    label="Booking page"
                    sort="landing"
                    hint="Visits to the photographer's /book page"
                    {...headerProps}
                  />
                  <th
                    className="pb-2 pl-3 text-right font-medium whitespace-nowrap"
                    title="Enquiries sent from the /book page, and the share of its visits"
                  >
                    Booking enquiries
                  </th>
                  <SortHeader label="Booked" sort="booked" {...headerProps} />
                </tr>
              </thead>
              <tbody>
                {data.rows.map((row, index) => (
                  <tr
                    key={row.photographerId}
                    className="border-b border-slate-100 align-top last:border-0"
                  >
                    <td className="py-2.5 text-slate-400 tabular-nums">
                      {index + 1}
                    </td>
                    <td className="py-2.5">
                      <Link
                        href={
                          `${BASE_PATH}/${row.photographerId}${detailQuery}` as Route
                        }
                        className="font-medium hover:underline"
                      >
                        {row.name}
                      </Link>
                      <span className="ml-2 text-xs text-slate-500">
                        {row.city ?? "No city"}
                      </span>
                      {row.isPublished ? null : (
                        <Badge variant="outline" className="ml-2">
                          Hidden
                        </Badge>
                      )}
                    </td>
                    <td className="py-2.5 pl-3 text-right tabular-nums">
                      <span className="font-medium">
                        {formatCount(row.views)}
                      </span>
                      <span className="block text-xs text-slate-400">
                        {formatCount(row.legacyViews)} loads
                      </span>
                    </td>
                    <td className="py-2.5 pl-3 text-right tabular-nums">
                      {formatCount(row.visitors)}
                    </td>
                    <td className="py-2.5 pl-3 text-right tabular-nums">
                      {formatDuration(row.avgSecondsOnProfile)}
                    </td>
                    <td className="py-2.5 pl-3 text-right tabular-nums">
                      {formatCount(row.contactClicks)}
                      {row.contactClicks ? (
                        <span className="block text-xs text-slate-400">
                          {row.calls} call · {row.emails} email
                          {row.gated ? ` · ${row.gated} at sign-in` : ""}
                        </span>
                      ) : null}
                    </td>
                    <td className="py-2.5 pl-3 text-right tabular-nums">
                      {formatRate(row.contactRate)}
                    </td>
                    <td className="py-2.5 pl-3 text-right tabular-nums">
                      <span className="font-medium">
                        {formatCount(row.p4uEnquiries)}
                      </span>
                      {row.p4uEnquiries ? (
                        <span className="block text-xs text-slate-400">
                          {row.profileEnquiries} form · {row.callLeads} call
                        </span>
                      ) : null}
                    </td>
                    <td className="py-2.5 pl-3 text-right tabular-nums">
                      {formatCount(row.landingVisits)}
                    </td>
                    <td className="py-2.5 pl-3 text-right tabular-nums">
                      {formatCount(row.landingEnquiries)}
                      {row.landingVisits ? (
                        <span className="block text-xs text-slate-400">
                          {formatRate(row.landingConversion)}
                        </span>
                      ) : null}
                    </td>
                    <td className="py-2.5 pl-3 text-right tabular-nums">
                      {formatCount(row.booked)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {data.matchingCount > data.rows.length ? (
              <p className="mt-3 text-xs text-slate-500">
                Showing the top {data.rows.length} of{" "}
                {formatCount(data.matchingCount)}. Use the search above to find
                anyone else.
              </p>
            ) : null}
          </div>
        )}
      </TrafficCard>
    </div>
  );
}
