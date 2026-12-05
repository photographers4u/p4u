import {
  ArrowRight,
  BadgeCheck,
  Gavel,
  Star,
  UserPlus,
  Users,
} from "lucide-react";
import type { Route } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { RangeTabs } from "@/components/admin/dashboard/range-tabs";
import { StatTile } from "@/components/admin/dashboard/stat-tile";
import { StaffActivityFeed } from "@/components/admin/staff/staff-activity-feed";
import { StaffAvatar } from "@/components/admin/staff/staff-avatar";
import { TrafficCard } from "@/components/admin/traffic/traffic-card";
import { PageHeader } from "@/components/admin/ui/page-header";
import { Badge } from "@/components/ui/badge";
import { formatCount, formatLastActive } from "@/lib/admin-analytics-format";
import {
  getAdminDashboardRangeFilters,
  getAdminDashboardRangeLabel,
} from "@/lib/admin-dashboard-range";
import type { SearchParamsRecord } from "@/lib/search-params";
import { STAFF_ROLE_LABELS } from "@/lib/staff-activity";
import { cn } from "@/lib/utils";
import { getAdminAuthSession } from "@/server/auth/session";
import {
  getStaffPerformance,
  type StaffPerformanceRow,
} from "@/server/services/staff-activity";

const BASE_PATH = "/admin/performance";

type MetricKey = Exclude<
  keyof StaffPerformanceRow,
  "id" | "name" | "email" | "role" | "isFormer" | "lastActiveAt"
>;

/** Matrix columns, left to right. Colour shades a cell by its column's max. */
const COLUMNS: {
  key: MetricKey;
  label: string;
  hint: string;
  color: string;
}[] = [
  {
    key: "onboarded",
    label: "Onboarded",
    hint: "Photographer profiles they created from the admin panel",
    color: "var(--viz-blue)",
  },
  {
    key: "liveNow",
    label: "Live now",
    hint: "Of the profiles they onboarded in this range, how many are live today",
    color: "var(--viz-aqua)",
  },
  {
    key: "approved",
    label: "Approved",
    hint: "Review decisions: approved",
    color: "var(--viz-green)",
  },
  {
    key: "rejected",
    label: "Rejected",
    hint: "Review decisions: rejected",
    color: "var(--viz-red)",
  },
  {
    key: "onHold",
    label: "On hold",
    hint: "Review decisions: put on hold",
    color: "var(--viz-orange)",
  },
  {
    key: "featured",
    label: "Featured",
    hint: "Profiles they added to the homepage carousel",
    color: "var(--viz-magenta)",
  },
  {
    key: "edits",
    label: "Edits",
    hint: "Profile, photo, contact, speciality and portfolio changes",
    color: "var(--muted-foreground)",
  },
  {
    key: "total",
    label: "Total",
    hint: "Every recorded action",
    color: "var(--foreground)",
  },
];

type PerformancePageProps = {
  searchParams: Promise<SearchParamsRecord>;
};

export default async function PerformancePage({
  searchParams,
}: PerformancePageProps) {
  await getAdminAuthSession({
    headers: await headers(),
    permission: "staff.view_performance",
  });

  const { range } = getAdminDashboardRangeFilters(await searchParams);
  const rangeLabel = getAdminDashboardRangeLabel(range).toLowerCase();
  const data = await getStaffPerformance(range);
  const now = Date.now();

  const columnMax = Object.fromEntries(
    COLUMNS.map((column) => [
      column.key,
      Math.max(0, ...data.rows.map((row) => row[column.key])),
    ]),
  ) as Record<MetricKey, number>;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Team performance"
        description="Who onboarded, reviewed and featured photographers, and when."
        actions={<RangeTabs activeRange={range} basePath={BASE_PATH} />}
      />

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile
          icon={UserPlus}
          label="Photographers onboarded"
          value={formatCount(data.totals.onboarded)}
          subtext={`${formatCount(data.totals.liveNow)} of them live today`}
        />
        <StatTile
          icon={Gavel}
          label="Review decisions"
          value={formatCount(data.totals.decisions)}
          subtext={`${formatCount(data.totals.approved)} approved`}
        />
        <StatTile
          icon={Star}
          label="Profiles featured"
          value={formatCount(data.totals.featured)}
          subtext="Added to the homepage carousel"
        />
        <StatTile
          icon={Users}
          label="Active staff"
          value={formatCount(data.activeStaff)}
          subtext={`of ${formatCount(data.rows.filter((row) => !row.isFormer).length)} with admin-panel access`}
        />
      </section>

      <TrafficCard
        title="Performance matrix"
        description={`Actions per person over the last ${rangeLabel}. Darker cells are the highest in their column. Open a person for their full history.`}
      >
        {data.rows.length === 0 ? (
          <p className="rounded-lg border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">
            No staff accounts yet
          </p>
        ) : (
          <div className="-mx-6 overflow-x-auto">
            <table className="w-full min-w-[880px] border-separate border-spacing-0 text-sm">
              <thead>
                <tr className="text-left text-xs font-medium text-slate-500">
                  <th className="sticky left-0 z-10 border-b border-slate-200 bg-white px-6 py-2.5 font-medium">
                    Team member
                  </th>
                  {COLUMNS.map((column) => (
                    <th
                      key={column.key}
                      title={column.hint}
                      className="cursor-help border-b border-slate-200 px-3 py-2.5 text-right font-medium whitespace-nowrap"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          aria-hidden
                          className="size-2 rounded-full"
                          style={{ backgroundColor: column.color }}
                        />
                        {column.label}
                      </span>
                    </th>
                  ))}
                  <th className="border-b border-slate-200 px-6 py-2.5 text-right font-medium whitespace-nowrap">
                    Last active
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((row) => {
                  const href = `${BASE_PATH}/${row.id}` as Route;
                  return (
                    <tr
                      key={row.id}
                      className={cn(
                        "group transition-colors hover:bg-slate-50/80",
                        row.isFormer && "text-slate-500",
                      )}
                    >
                      <td className="sticky left-0 z-10 border-b border-slate-100 bg-white px-6 py-3 group-hover:bg-slate-50">
                        <Link href={href} className="flex items-center gap-3">
                          <StaffAvatar name={row.name} />
                          <span className="min-w-0">
                            <span className="flex items-center gap-2">
                              <span className="truncate font-medium text-slate-950 group-hover:underline">
                                {row.name}
                              </span>
                              <Badge variant="outline" className="shrink-0">
                                {row.isFormer
                                  ? "Former"
                                  : (STAFF_ROLE_LABELS[row.role ?? ""] ??
                                    "Staff")}
                              </Badge>
                            </span>
                            {row.email ? (
                              <span className="block truncate text-xs text-slate-500">
                                {row.email}
                              </span>
                            ) : null}
                          </span>
                        </Link>
                      </td>
                      {COLUMNS.map((column) => (
                        <MetricCell
                          key={column.key}
                          value={row[column.key]}
                          max={columnMax[column.key]}
                          color={column.color}
                          emphasis={column.key === "total"}
                        />
                      ))}
                      <td className="border-b border-slate-100 px-6 py-3 text-right text-xs whitespace-nowrap text-slate-500">
                        {row.lastActiveAt
                          ? formatLastActive(row.lastActiveAt, now)
                          : "No activity yet"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </TrafficCard>

      <section className="grid gap-4 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <TrafficCard
          title="Recent activity"
          description={`The latest actions over the last ${rangeLabel}`}
        >
          <StaffActivityFeed
            entries={data.recent}
            emptyText="Nothing recorded in this range yet"
          />
        </TrafficCard>

        <TrafficCard title="How this is counted">
          <ul className="space-y-3 text-sm text-slate-600">
            <li className="flex gap-2.5">
              <BadgeCheck className="mt-0.5 size-4 shrink-0 text-slate-400" />
              Every admin-panel action on a photographer is logged with who did
              it and when: creating a profile, approving, rejecting, holding,
              featuring and editing.
            </li>
            <li className="flex gap-2.5">
              <BadgeCheck className="mt-0.5 size-4 shrink-0 text-slate-400" />
              Reviews from before the log come from each profile&apos;s saved
              reviewer, marked &ldquo;from earlier review data&rdquo;. Only a
              profile&apos;s latest review was saved, so earlier decisions on
              the same profile are missing. Onboarding and featuring were never
              saved before, so they count from when the log was switched on.
            </li>
            <li className="flex gap-2.5">
              <BadgeCheck className="mt-0.5 size-4 shrink-0 text-slate-400" />
              People who lost admin-panel access stay in the matrix as
              &ldquo;Former&rdquo; for any range in which they acted.
            </li>
          </ul>
          <Link
            href={"/admin/team" as Route}
            className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-slate-700 hover:text-slate-950"
          >
            Manage staff accounts
            <ArrowRight className="size-3.5" />
          </Link>
        </TrafficCard>
      </section>
    </div>
  );
}

function MetricCell({
  value,
  max,
  color,
  emphasis,
}: {
  value: number;
  max: number;
  color: string;
  emphasis?: boolean;
}) {
  // Shade from 0% (nothing) to 22% (column leader) of the column colour.
  const strength = max > 0 ? Math.round((value / max) * 22) : 0;
  const isLeader = value > 0 && value === max;

  return (
    <td className="border-b border-slate-100 px-1.5 py-1.5 text-right">
      <span
        className={cn(
          "block rounded-md px-2.5 py-2 font-mono tabular-nums",
          value === 0 ? "text-slate-300" : "text-slate-900",
          (emphasis || isLeader) && value > 0 && "font-semibold",
        )}
        style={
          strength > 0
            ? {
                backgroundColor: `color-mix(in oklab, ${color} ${strength}%, transparent)`,
              }
            : undefined
        }
      >
        {formatCount(value)}
      </span>
    </td>
  );
}
