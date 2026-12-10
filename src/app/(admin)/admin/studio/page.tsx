import {
  Activity,
  Building2,
  CreditCard,
  FolderKanban,
  Inbox,
  IndianRupee,
  Wallet,
} from "lucide-react";
import type { Metadata, Route } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import {
  DonutChart,
  type DonutChartSlice,
} from "@/components/admin/dashboard/donut-chart";
import {
  type PipelineBarRow,
  PipelineBars,
} from "@/components/admin/dashboard/pipeline-bars";
import { RangeTabs } from "@/components/admin/dashboard/range-tabs";
import { StatTile } from "@/components/admin/dashboard/stat-tile";
import { TrendChart } from "@/components/admin/dashboard/trend-chart";
import { PageHeader } from "@/components/admin/ui/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  formatCount,
  formatDate,
  formatInr,
  formatRate,
} from "@/lib/admin-analytics-format";
import {
  CATEGORICAL_PALETTE,
  ENQUIRY_STATUS_COLORS,
  OTHER_BUCKET_COLOR,
  STUDIO_BAR_COLOR,
  STUDIO_ENQUIRIES_COLOR,
  STUDIO_PROJECTS_COLOR,
} from "@/lib/admin-dashboard-colors";
import { getAdminDashboardRangeFilters } from "@/lib/admin-dashboard-range";
import { hasAdminPermission } from "@/lib/admin-permissions";
import type { SearchParamsRecord } from "@/lib/search-params";
import {
  enquiryChannelLabels,
  enquirySourceLabels,
  enquiryStatusLabels,
  quotationStatusLabels,
  shootTypeLabels,
} from "@/lib/studio";
import { getAdminAuthSession } from "@/server/auth/session";
import { getAdminStudioOverview } from "@/server/services/admin-analytics";
import {
  enquiryStatusValues,
  quotationStatusValues,
} from "@/zod/schema/studio";

export const metadata: Metadata = { title: "P4U Studio analytics" };

const BASE_PATH = "/admin/studio";

/** Studio-facing labels say "you"; admins need the neutral wording. */
const CHANNEL_LABELS: Record<string, string> = {
  ...enquiryChannelLabels,
  manual: "Added manually",
};

function label(labels: Record<string, string>, key: string) {
  return labels[key] ?? key.replaceAll("_", " ");
}

export default async function AdminStudioPage({
  searchParams,
}: {
  searchParams: Promise<SearchParamsRecord>;
}) {
  const session = await getAdminAuthSession({ headers: await headers() });
  const canViewBilling = hasAdminPermission(session.user.role, "billing.view");
  const { range } = getAdminDashboardRangeFilters(await searchParams);
  const data = await getAdminStudioOverview(range);

  const statusCounts = new Map(
    data.enquiryStatus.map((row) => [row.key, row.count]),
  );
  const statusRows: PipelineBarRow[] = enquiryStatusValues.map((status) => ({
    key: status,
    label: enquiryStatusLabels[status],
    value: statusCounts.get(status) ?? 0,
    color: ENQUIRY_STATUS_COLORS[status] ?? OTHER_BUCKET_COLOR,
  }));

  const channelSlices: DonutChartSlice[] = data.enquiryChannels.map(
    (row, index) => ({
      key: row.key,
      label: label(CHANNEL_LABELS, row.key),
      value: row.count,
      color: CATEGORICAL_PALETTE[index % CATEGORICAL_PALETTE.length],
    }),
  );

  const toBars = (
    rows: { key: string; count: number }[],
    labels: Record<string, string>,
  ): PipelineBarRow[] =>
    rows.slice(0, 8).map((row) => ({
      key: row.key,
      label: label(labels, row.key),
      value: row.count,
      color: STUDIO_BAR_COLOR,
    }));

  const quotationCounts = new Map(
    data.quotations.map((row) => [row.key, row.count]),
  );
  const quotationRows: PipelineBarRow[] = quotationStatusValues.map(
    (status) => ({
      key: status,
      label: quotationStatusLabels[status],
      value: quotationCounts.get(status) ?? 0,
      color: STUDIO_BAR_COLOR,
    }),
  );

  return (
    <div className="space-y-8">
      <PageHeader
        title="P4U Studio"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {canViewBilling ? (
              <Button asChild variant="outline" size="sm">
                <Link href={"/admin/studio/subscriptions" as Route}>
                  <CreditCard className="size-4" />
                  Subscriptions
                </Link>
              </Button>
            ) : null}
            <RangeTabs activeRange={range} basePath={BASE_PATH} />
          </div>
        }
      />

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <StatTile
          icon={Building2}
          label="Studios"
          value={formatCount(data.studios.total)}
          subtext={`+${formatCount(data.studios.newInWindow)} in range · ${formatCount(data.studios.solo)} solo · ${formatCount(data.studios.team)} teams`}
        />
        <StatTile
          icon={Activity}
          label="Active studios"
          value={formatCount(data.activeStudios.current)}
          change={data.activeStudios}
          subtext={`${formatRate(data.studios.total > 0 ? data.activeStudios.current / data.studios.total : null)} of all studios did something in range`}
          tone="highlight"
        />
        <StatTile
          icon={Inbox}
          label="Enquiries received"
          value={formatCount(data.enquiries.current)}
          change={data.enquiries}
          subtext={`${formatRate(data.enquiryWinRate)} marked booked`}
        />
        <StatTile
          icon={FolderKanban}
          label="Projects created"
          value={formatCount(data.projects.current)}
          change={data.projects}
          subtext={`${formatCount(data.contractsAccepted)} contracts accepted`}
        />
        <StatTile
          icon={IndianRupee}
          label="Booked value"
          value={formatInr(data.bookedValue.current)}
          change={data.bookedValue}
          subtext="Total value of projects created"
        />
        <StatTile
          icon={Wallet}
          label="Payments recorded"
          value={formatInr(data.payments.current)}
          change={data.payments}
          subtext="Client payments logged by studios"
        />
      </section>

      <Card className="rounded-lg border-slate-200 text-slate-950 shadow-sm">
        <CardHeader>
          <CardTitle>Enquiries and projects</CardTitle>
          <CardDescription>Across every studio</CardDescription>
        </CardHeader>
        <CardContent>
          <TrendChart
            data={data.series}
            series={[
              {
                key: "enquiries",
                label: "Enquiries",
                color: STUDIO_ENQUIRIES_COLOR,
              },
              {
                key: "projects",
                label: "Projects",
                color: STUDIO_PROJECTS_COLOR,
              },
            ]}
          />
        </CardContent>
      </Card>

      <section className="grid gap-4 lg:grid-cols-3">
        <Card className="rounded-lg border-slate-200 text-slate-950 shadow-sm">
          <CardHeader>
            <CardTitle>Enquiry pipeline</CardTitle>
            <CardDescription>
              Status of enquiries received in range
            </CardDescription>
          </CardHeader>
          <CardContent>
            <PipelineBars rows={statusRows} />
          </CardContent>
        </Card>

        <Card className="rounded-lg border-slate-200 text-slate-950 shadow-sm">
          <CardHeader>
            <CardTitle>How leads arrive</CardTitle>
            <CardDescription>Enquiries by channel</CardDescription>
          </CardHeader>
          <CardContent>
            <DonutChart data={channelSlices} />
          </CardContent>
        </Card>

        <Card className="rounded-lg border-slate-200 text-slate-950 shadow-sm">
          <CardHeader>
            <CardTitle>Lead sources</CardTitle>
            <CardDescription>
              Where clients say they found the studio
            </CardDescription>
          </CardHeader>
          <CardContent>
            <PipelineBars
              rows={toBars(data.enquirySources, enquirySourceLabels)}
            />
          </CardContent>
        </Card>
      </section>

      <section className="grid gap-4 lg:grid-cols-3">
        <Card className="rounded-lg border-slate-200 text-slate-950 shadow-sm">
          <CardHeader>
            <CardTitle>Landing pages</CardTitle>
            <CardDescription>Studio enquiry pages on P4U</CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-2 gap-4 text-sm">
              {[
                ["Pages live", formatCount(data.studios.withLandingPage)],
                ["Visits", formatCount(data.landingVisits)],
                ["Enquiries", formatCount(data.landingEnquiries)],
                ["Visit → enquiry", formatRate(data.landingConversion)],
              ].map(([term, value]) => (
                <div key={term} className="rounded-lg bg-slate-50 p-3">
                  <dt className="text-xs text-slate-500">{term}</dt>
                  <dd className="mt-1 text-xl font-semibold tabular-nums">
                    {value}
                  </dd>
                </div>
              ))}
            </dl>
          </CardContent>
        </Card>

        <Card className="rounded-lg border-slate-200 text-slate-950 shadow-sm">
          <CardHeader>
            <CardTitle>Quotations</CardTitle>
            <CardDescription>Created in range, by status</CardDescription>
          </CardHeader>
          <CardContent>
            <PipelineBars rows={quotationRows} />
          </CardContent>
        </Card>

        <Card className="rounded-lg border-slate-200 text-slate-950 shadow-sm">
          <CardHeader>
            <CardTitle>Shoot types</CardTitle>
            <CardDescription>Projects created in range</CardDescription>
          </CardHeader>
          <CardContent>
            <PipelineBars rows={toBars(data.projectTypes, shootTypeLabels)} />
          </CardContent>
        </Card>
      </section>

      <Card className="rounded-lg border-slate-200 text-slate-950 shadow-sm">
        <CardHeader>
          <CardTitle>Most active studios</CardTitle>
          <CardDescription>
            Ranked by projects, then enquiries, then payments in range
          </CardDescription>
        </CardHeader>
        <CardContent>
          {data.leaderboard.length === 0 ? (
            <p className="text-sm text-slate-500">
              No studio activity in this range yet
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                    <th className="pb-2 font-medium">Studio</th>
                    <th className="pb-2 font-medium">Owner</th>
                    <th className="pb-2 text-right font-medium">Team</th>
                    <th className="pb-2 text-right font-medium">Enquiries</th>
                    <th className="pb-2 text-right font-medium">Projects</th>
                    <th className="pb-2 text-right font-medium">Payments</th>
                    <th className="pb-2 text-right font-medium">Joined</th>
                  </tr>
                </thead>
                <tbody>
                  {data.leaderboard.map((row) => (
                    <tr
                      key={row.studioId}
                      className="border-b border-slate-100 last:border-0"
                    >
                      <td className="py-2.5">
                        <p className="font-medium">{row.name}</p>
                        <p className="text-xs text-slate-500">
                          {row.city ?? "No city"}
                          <Badge variant="outline" className="ml-2">
                            {row.kind === "solo" ? "Solo" : "Team"}
                          </Badge>
                        </p>
                      </td>
                      <td className="py-2.5">
                        <p className="truncate">{row.ownerName ?? "—"}</p>
                        <p className="truncate text-xs text-slate-500">
                          {row.ownerEmail ?? ""}
                        </p>
                      </td>
                      <td className="py-2.5 text-right tabular-nums">
                        {formatCount(row.members)}
                      </td>
                      <td className="py-2.5 text-right tabular-nums">
                        {formatCount(row.enquiries)}
                      </td>
                      <td className="py-2.5 text-right tabular-nums">
                        {formatCount(row.projects)}
                      </td>
                      <td className="py-2.5 text-right tabular-nums">
                        {formatInr(row.revenue)}
                      </td>
                      <td className="py-2.5 text-right text-slate-500">
                        {formatDate(row.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
