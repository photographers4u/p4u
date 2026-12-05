import {
  ArrowLeft,
  BadgeCheck,
  CircleSlash,
  PencilLine,
  Star,
  UserPlus,
} from "lucide-react";
import type { Route } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { RangeTabs } from "@/components/admin/dashboard/range-tabs";
import { StatTile } from "@/components/admin/dashboard/stat-tile";
import { StaffActivityFeed } from "@/components/admin/staff/staff-activity-feed";
import { StaffAvatar } from "@/components/admin/staff/staff-avatar";
import { TrafficCard } from "@/components/admin/traffic/traffic-card";
import { Badge } from "@/components/ui/badge";
import { formatCount, formatLastActive } from "@/lib/admin-analytics-format";
import {
  getAdminDashboardRangeFilters,
  getAdminDashboardRangeLabel,
} from "@/lib/admin-dashboard-range";
import type { SearchParamsRecord } from "@/lib/search-params";
import { STAFF_ROLE_LABELS } from "@/lib/staff-activity";
import { getAdminAuthSession } from "@/server/auth/session";
import { getStaffMemberPerformance } from "@/server/services/staff-activity";

type StaffPerformancePageProps = {
  params: Promise<{ staffId: string }>;
  searchParams: Promise<SearchParamsRecord>;
};

export default async function StaffPerformancePage({
  params,
  searchParams,
}: StaffPerformancePageProps) {
  await getAdminAuthSession({
    headers: await headers(),
    permission: "staff.view_performance",
  });

  const { staffId } = await params;
  const { range } = getAdminDashboardRangeFilters(await searchParams);
  const rangeLabel = getAdminDashboardRangeLabel(range).toLowerCase();
  const data = await getStaffMemberPerformance(staffId, range);

  if (!data) {
    notFound();
  }

  const { row, activity } = data;
  const decisions = row.approved + row.rejected + row.onHold;

  return (
    <div className="space-y-6">
      <Link
        href={"/admin/performance" as Route}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-slate-950"
      >
        <ArrowLeft className="size-4" />
        Team performance
      </Link>

      <section className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <StaffAvatar name={row.name} className="size-14 text-base" />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-semibold text-slate-950">
                {row.name}
              </h1>
              <Badge variant="outline">
                {row.isFormer
                  ? "Former staff"
                  : (STAFF_ROLE_LABELS[row.role ?? ""] ?? "Staff")}
              </Badge>
            </div>
            <p className="mt-0.5 text-sm text-slate-500">
              {[
                row.email,
                row.lastActiveAt
                  ? `Last active ${formatLastActive(row.lastActiveAt).toLowerCase()}`
                  : "No activity yet",
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
        </div>
        <RangeTabs
          activeRange={range}
          basePath={`/admin/performance/${staffId}`}
        />
      </section>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <StatTile
          icon={UserPlus}
          label="Onboarded"
          value={formatCount(row.onboarded)}
          subtext={`${formatCount(row.liveNow)} live today`}
        />
        <StatTile
          icon={BadgeCheck}
          label="Approved"
          value={formatCount(row.approved)}
          subtext={`of ${formatCount(decisions)} review decisions`}
        />
        <StatTile
          icon={CircleSlash}
          label="Rejected"
          value={formatCount(row.rejected)}
          subtext={`${formatCount(row.onHold)} put on hold`}
        />
        <StatTile
          icon={Star}
          label="Featured"
          value={formatCount(row.featured)}
          subtext={`${formatCount(row.unfeatured)} removed from featured`}
        />
        <StatTile
          icon={PencilLine}
          label="Profile edits"
          value={formatCount(row.edits)}
          subtext={`${formatCount(row.total)} actions in total`}
        />
      </section>

      <TrafficCard
        title="Activity history"
        description={
          activity.length >= 200
            ? `The latest 200 actions, newest first. Counts above cover the last ${rangeLabel}.`
            : `Everything recorded, newest first. Counts above cover the last ${rangeLabel}.`
        }
      >
        <StaffActivityFeed
          entries={activity}
          hide="actor"
          emptyText={`${row.name} has no recorded activity yet`}
        />
      </TrafficCard>
    </div>
  );
}
