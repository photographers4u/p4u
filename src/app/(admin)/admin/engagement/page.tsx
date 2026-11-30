import {
  Bookmark,
  Eye,
  EyeOff,
  LockKeyhole,
  MousePointerClick,
  Percent,
  PhoneCall,
  UserRoundSearch,
} from "lucide-react";
import type { Metadata, Route } from "next";
import Link from "next/link";
import {
  DonutChart,
  type DonutChartSlice,
} from "@/components/admin/dashboard/donut-chart";
import { RangeTabs } from "@/components/admin/dashboard/range-tabs";
import { StatTile } from "@/components/admin/dashboard/stat-tile";
import { TrendChart } from "@/components/admin/dashboard/trend-chart";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { formatCount, formatRate } from "@/lib/admin-analytics-format";
import {
  CONTACT_CALL_COLOR,
  CONTACT_EMAIL_COLOR,
  CONTACTS_COLOR,
  GATED_CONTACT_COLOR,
  PROFILE_VIEWS_COLOR,
} from "@/lib/admin-dashboard-colors";
import { getAdminDashboardRangeFilters } from "@/lib/admin-dashboard-range";
import type { SearchParamsRecord } from "@/lib/search-params";
import type { PhotographerEngagementRow } from "@/server/db/dal/admin-analytics";
import { getAdminEngagementOverview } from "@/server/services/admin-analytics";

export const metadata: Metadata = { title: "Engagement" };

const BASE_PATH = "/admin/engagement";

export default async function AdminEngagementPage({
  searchParams,
}: {
  searchParams: Promise<SearchParamsRecord>;
}) {
  const { range } = getAdminDashboardRangeFilters(await searchParams);
  const data = await getAdminEngagementOverview(range);

  const methodSlices: DonutChartSlice[] = [
    {
      key: "call",
      label: "Calls",
      value: data.contactCalls,
      color: CONTACT_CALL_COLOR,
    },
    {
      key: "email",
      label: "Emails",
      value: data.contactEmails,
      color: CONTACT_EMAIL_COLOR,
    },
  ];

  return (
    <div className="space-y-8">
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-950">Engagement</h1>
          <p className="mt-1 text-sm text-slate-500">
            How clients find and contact photographers on the marketplace.
            Changes compare with the previous period of the same length.
          </p>
        </div>
        <RangeTabs activeRange={range} basePath={BASE_PATH} />
      </section>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile
          icon={Eye}
          label="Profile views"
          value={formatCount(data.views.current)}
          change={data.views}
          subtext={`${formatCount(data.anonymousViews)} from signed-out visitors`}
        />
        <StatTile
          icon={PhoneCall}
          label="Contact clicks"
          value={formatCount(data.contacts.current)}
          change={data.contacts}
          subtext={`${formatCount(data.contactCalls)} calls · ${formatCount(data.contactEmails)} emails`}
        />
        <StatTile
          icon={Percent}
          label="View → contact rate"
          value={formatRate(data.conversionRate)}
          subtext={`Signed-in contacts only · previous ${formatRate(data.previousConversionRate)}`}
        />
        <StatTile
          icon={Bookmark}
          label="Profiles saved"
          value={formatCount(data.bookmarks.current)}
          change={data.bookmarks}
        />
      </section>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile
          icon={LockKeyhole}
          label="Stopped at sign-in"
          value={formatCount(data.gatedAttempts.current)}
          change={data.gatedAttempts}
          subtext="Signed-out visitors who tapped Call or Email and were asked to sign in"
          tone="highlight"
        />
        <StatTile
          icon={UserRoundSearch}
          label="Signed-in viewers"
          value={formatCount(data.uniqueViewers)}
          subtext="Unique accounts that opened a profile"
        />
        <StatTile
          icon={MousePointerClick}
          label="People who reached out"
          value={formatCount(data.uniqueContacters)}
          subtext="Unique accounts that called or emailed"
        />
        <Link
          href={"/admin/photographers?status=approved" as Route}
          className="block rounded-lg transition hover:ring-2 hover:ring-slate-200"
        >
          <StatTile
            icon={EyeOff}
            label="Live profiles with no views"
            value={formatCount(data.unseenLive)}
            subtext="Candidates for featuring or a profile refresh"
          />
        </Link>
      </section>

      <section className="grid gap-4 xl:grid-cols-2">
        <Card className="rounded-lg border-slate-200 text-slate-950 shadow-sm">
          <CardHeader>
            <CardTitle>Profile views</CardTitle>
            <CardDescription>Marketplace traffic over time</CardDescription>
          </CardHeader>
          <CardContent>
            <TrendChart
              data={data.series}
              series={[
                { key: "views", label: "Views", color: PROFILE_VIEWS_COLOR },
              ]}
            />
          </CardContent>
        </Card>

        <Card className="rounded-lg border-slate-200 text-slate-950 shadow-sm">
          <CardHeader>
            <CardTitle>Contact intent</CardTitle>
            <CardDescription>
              Signed-in contacts vs. clicks stopped at the sign-in page
            </CardDescription>
          </CardHeader>
          <CardContent>
            <TrendChart
              data={data.series}
              series={[
                { key: "contacts", label: "Contacts", color: CONTACTS_COLOR },
                {
                  key: "gated",
                  label: "Stopped at sign-in",
                  color: GATED_CONTACT_COLOR,
                },
              ]}
            />
          </CardContent>
        </Card>
      </section>

      <section className="grid gap-4 xl:grid-cols-2">
        <LeaderboardCard
          title="Most viewed photographers"
          description="Who clients look at the most"
          rows={data.topByViews}
        />
        <LeaderboardCard
          title="Most contacted photographers"
          description="Who turns views into enquiries"
          rows={data.topByContacts}
        />
      </section>

      <section className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <Card className="rounded-lg border-slate-200 text-slate-950 shadow-sm">
          <CardHeader>
            <CardTitle>Demand by city</CardTitle>
            <CardDescription>
              Views and contacts on photographers in each city
            </CardDescription>
          </CardHeader>
          <CardContent>
            {data.cities.length === 0 ? (
              <p className="text-sm text-slate-500">No activity yet</p>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                    <th className="pb-2 font-medium">City</th>
                    <th className="pb-2 text-right font-medium">Views</th>
                    <th className="pb-2 text-right font-medium">Contacts</th>
                    <th className="pb-2 text-right font-medium">Rate</th>
                  </tr>
                </thead>
                <tbody>
                  {data.cities.map((row) => (
                    <tr
                      key={row.city}
                      className="border-b border-slate-100 last:border-0"
                    >
                      <td className="py-2.5 font-medium">{row.city}</td>
                      <td className="py-2.5 text-right tabular-nums">
                        {formatCount(row.views)}
                      </td>
                      <td className="py-2.5 text-right tabular-nums">
                        {formatCount(row.contacts)}
                      </td>
                      <td className="py-2.5 text-right text-slate-500 tabular-nums">
                        {formatRate(
                          row.views > 0 ? row.contacts / row.views : null,
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>

        <Card className="rounded-lg border-slate-200 text-slate-950 shadow-sm">
          <CardHeader>
            <CardTitle>How clients get in touch</CardTitle>
            <CardDescription>Contact clicks by method</CardDescription>
          </CardHeader>
          <CardContent>
            <DonutChart data={methodSlices} />
          </CardContent>
        </Card>
      </section>
    </div>
  );
}

function LeaderboardCard({
  title,
  description,
  rows,
}: {
  title: string;
  description: string;
  rows: PhotographerEngagementRow[];
}) {
  return (
    <Card className="rounded-lg border-slate-200 text-slate-950 shadow-sm">
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          <p className="text-sm text-slate-500">
            No activity in this range yet
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[480px] text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                  <th className="w-8 pb-2 font-medium">#</th>
                  <th className="pb-2 font-medium">Photographer</th>
                  <th className="pb-2 text-right font-medium">Views</th>
                  <th className="pb-2 text-right font-medium">Contacts</th>
                  <th className="pb-2 text-right font-medium">Rate</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, index) => (
                  <tr
                    key={row.photographerId}
                    className="border-b border-slate-100 last:border-0"
                  >
                    <td className="py-2.5 text-slate-400 tabular-nums">
                      {index + 1}
                    </td>
                    <td className="py-2.5">
                      <Link
                        href={
                          `/admin/photographer/${row.photographerId}` as Route
                        }
                        className="font-medium hover:underline"
                      >
                        {row.name ?? "Untitled profile"}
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
                    <td className="py-2.5 text-right tabular-nums">
                      {formatCount(row.views)}
                    </td>
                    <td className="py-2.5 text-right tabular-nums">
                      {formatCount(row.contacts)}
                    </td>
                    <td className="py-2.5 text-right text-slate-500 tabular-nums">
                      {formatRate(
                        row.views > 0 ? row.contacts / row.views : null,
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
