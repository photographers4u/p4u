import {
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  Building2,
  Camera,
  CircleCheck,
  Globe,
  Hourglass,
  Images,
  MousePointerClick,
  UserPlus,
  Users,
} from "lucide-react";
import type { Route } from "next";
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
import { TrafficCard } from "@/components/admin/traffic/traffic-card";
import { EmptyState } from "@/components/admin/ui/empty-state";
import { PageHeader } from "@/components/admin/ui/page-header";
import { Badge } from "@/components/ui/badge";
import { formatCount, formatLastActive } from "@/lib/admin-analytics-format";
import {
  CATEGORICAL_PALETTE,
  ONBOARDING_FUNNEL_COLORS,
  PHOTOGRAPHER_SIGNUPS_COLOR,
  PHOTOGRAPHER_STATUS_COLORS,
  SPECIALITY_BAR_COLOR,
  USER_SIGNUPS_COLOR,
} from "@/lib/admin-dashboard-colors";
import {
  getAdminDashboardRangeFilters,
  getAdminDashboardRangeLabel,
} from "@/lib/admin-dashboard-range";
import { getAdminPhotographerStatusFilterLabel } from "@/lib/admin-photographer-list";
import {
  getPhotographerStatusViewModel,
  getProfileInitials,
} from "@/lib/photographer-presentation";
import type { SearchParamsRecord } from "@/lib/search-params";
import { cn } from "@/lib/utils";
import { getAuthSession } from "@/server/auth/session";
import type { AdminDashboardOverview } from "@/server/services/admin-dashboard";
import { getAdminDashboardOverview } from "@/server/services/admin-dashboard";
import { ONBOARDING_STEPS } from "@/zod/helpers";
import type { PhotographerWorkflowStatus } from "@/zod/schema/photographer";

// The team works in India; greet and date by IST whatever the server's zone.
const TIME_ZONE = "Asia/Kolkata";
const todayFormatter = new Intl.DateTimeFormat("en-IN", {
  weekday: "long",
  day: "numeric",
  month: "long",
  timeZone: TIME_ZONE,
});
const hourFormatter = new Intl.DateTimeFormat("en-IN", {
  hour: "numeric",
  hourCycle: "h23",
  timeZone: TIME_ZONE,
});

const STATUS_PIPELINE_ORDER: PhotographerWorkflowStatus[] = [
  "draft",
  "submitted",
  "pending_verification",
  "on_hold",
  "rejected",
  "approved",
];

/** The statuses a staff member has to act on, in the order to tackle them. */
const REVIEW_QUEUE: {
  status: PhotographerWorkflowStatus;
  label: string;
  hint: string;
}[] = [
  {
    status: "submitted",
    label: "Submitted",
    hint: "Hidden until approved",
  },
  {
    status: "pending_verification",
    label: "Pending verification",
    hint: "Live, waiting for a call",
  },
  { status: "on_hold", label: "On hold", hint: "Paused by the team" },
];

const ROLE_LABELS: Record<string, string> = {
  admin: "Admin",
  sales: "Sales",
  user: "User",
  photographer: "Photographer",
};

const QUICK_LINKS: {
  title: string;
  description: string;
  href: Route;
  icon: typeof Camera;
}[] = [
  {
    title: "Photographers",
    description: "Review, verify and edit profiles",
    href: "/admin/photographers" as Route,
    icon: Camera,
  },
  {
    title: "Engagement",
    description: "How clients find and contact them",
    href: "/admin/engagement" as Route,
    icon: MousePointerClick,
  },
  {
    title: "Website traffic",
    description: "Visitors, sources and speed",
    href: "/admin/traffic" as Route,
    icon: Globe,
  },
  {
    title: "P4U Studio",
    description: "CRM adoption and bookings",
    href: "/admin/studio" as Route,
    icon: Building2,
  },
];

type AdminPageProps = {
  searchParams: Promise<SearchParamsRecord>;
};

function getGreeting(now: Date) {
  const hour = Number(hourFormatter.format(now));
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

export default async function AdminPage({ searchParams }: AdminPageProps) {
  const params = await searchParams;
  const { range } = getAdminDashboardRangeFilters(params);
  const [overview, session] = await Promise.all([
    getAdminDashboardOverview(range),
    // The admin layout already gates access; this only reads the name.
    getAuthSession({ headers: await headers() }),
  ]);

  const now = new Date();
  const firstName = session?.user.name?.trim().split(/\s+/)[0];
  const rangeLabel = getAdminDashboardRangeLabel(range).toLowerCase();

  const statusCountMap = new Map(
    overview.statusCounts.map((entry) => [entry.status, entry.count]),
  );
  const queueCount = REVIEW_QUEUE.reduce(
    (sum, step) => sum + (statusCountMap.get(step.status) ?? 0),
    0,
  );

  const pipelineRows: PipelineBarRow[] = STATUS_PIPELINE_ORDER.map(
    (status) => ({
      key: status,
      label: getAdminPhotographerStatusFilterLabel(status),
      value: statusCountMap.get(status) ?? 0,
      color: PHOTOGRAPHER_STATUS_COLORS[status],
    }),
  );

  const cityDonutData: DonutChartSlice[] = overview.cityCounts.map(
    (entry, index) => ({
      key: entry.city,
      label: entry.city,
      value: entry.count,
      color: CATEGORICAL_PALETTE[index % CATEGORICAL_PALETTE.length],
    }),
  );

  const onboardingCountMap = new Map(
    overview.onboardingStepCounts.map((entry) => [entry.step, entry.count]),
  );
  const onboardingRows: PipelineBarRow[] = ONBOARDING_STEPS.map((step) => ({
    key: String(step),
    label: `Step ${step} of ${ONBOARDING_STEPS.length}`,
    value: onboardingCountMap.get(step) ?? 0,
    color: ONBOARDING_FUNNEL_COLORS[step - 1],
  }));

  const specialityRows: PipelineBarRow[] = overview.topSpecialities.map(
    (entry) => ({
      key: entry.id,
      label: entry.name,
      value: entry.count,
      color: SPECIALITY_BAR_COLOR,
    }),
  );

  const signupTrend = mergeSignupSeries(overview);
  const newPhotographers = overview.photographerSignups.reduce(
    (sum, point) => sum + point.count,
    0,
  );

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={todayFormatter.format(now)}
        title={`${getGreeting(now)}${firstName ? `, ${firstName}` : ""}`}
        actions={<RangeTabs activeRange={range} />}
      />

      <section className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <ReviewQueueCard
          avgTurnaroundDays={overview.avgReviewTurnaroundDays}
          queueCount={queueCount}
          statusCountMap={statusCountMap}
        />

        <div className="grid gap-4 sm:grid-cols-2">
          <StatTile
            icon={BadgeCheck}
            label="Live photographers"
            value={formatCount(overview.totals.published)}
            subtext={`of ${formatCount(overview.totals.total)} profiles · ${formatCount(overview.totals.featured)} featured`}
          />
          <StatTile
            icon={UserPlus}
            label={`New photographers (${rangeLabel})`}
            value={formatCount(newPhotographers)}
            subtext={`${formatCount(statusCountMap.get("draft") ?? 0)} drafts still onboarding`}
          />
          <StatTile
            icon={Users}
            label="Users"
            value={formatCount(overview.users.total)}
            subtext={`+${formatCount(overview.users.newInRange)} in the last ${rangeLabel}`}
          />
          <StatTile
            icon={Images}
            label="Portfolio photos"
            value={formatCount(overview.portfolioUploadCount)}
            subtext={`${formatCount(overview.bookmarkCount)} saves by users`}
          />
        </div>
      </section>

      <nav
        aria-label="Admin sections"
        className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
      >
        {QUICK_LINKS.map(({ title, description, href, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            className="group flex items-center gap-3 rounded-lg border border-slate-200 bg-white p-4 transition hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-[0_8px_24px_-16px_rgba(15,23,42,0.35)]"
          >
            <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-slate-50 text-slate-700 ring-1 ring-black/5 transition-colors group-hover:bg-slate-950 group-hover:text-white">
              <Icon className="size-4.5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold text-slate-950">
                {title}
              </span>
              <span className="block truncate text-xs text-slate-500">
                {description}
              </span>
            </span>
            <ArrowUpRight className="size-4 shrink-0 text-slate-400 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-slate-950" />
          </Link>
        ))}
      </nav>

      <section className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <TrafficCard
          title="Sign-ups"
          description={`New photographer profiles and user accounts over the last ${rangeLabel}`}
        >
          <TrendChart
            data={signupTrend}
            series={[
              {
                key: "photographers",
                label: "Photographers",
                color: PHOTOGRAPHER_SIGNUPS_COLOR,
              },
              { key: "users", label: "Users", color: USER_SIGNUPS_COLOR },
            ]}
            emptyText="No sign-ups in this range yet"
          />
        </TrafficCard>

        <TrafficCard
          title="Pipeline"
          description="Every photographer profile by status"
        >
          <PipelineBars rows={pipelineRows} />
        </TrafficCard>
      </section>

      <section className="grid gap-4 lg:grid-cols-3">
        <TrafficCard
          title="Onboarding funnel"
          description="Self-serve drafts by step reached"
        >
          <PipelineBars rows={onboardingRows} />
        </TrafficCard>
        <TrafficCard
          title="Top specialities"
          description="Most offered by photographers"
        >
          <PipelineBars rows={specialityRows} />
        </TrafficCard>
        <TrafficCard
          title="Top cities"
          description="Where photographers are based"
        >
          <DonutChart data={cityDonutData} />
        </TrafficCard>
      </section>

      <section className="grid gap-4 lg:grid-cols-3">
        <TrafficCard title="New profiles" description="Latest sign-ups">
          <PhotographerActivity
            entries={overview.recentlyCreated}
            emptyText="No photographer profiles yet"
            getDate={(entry) => entry.createdAt}
            now={now.getTime()}
          />
        </TrafficCard>
        <TrafficCard
          title="Recently reviewed"
          description="Latest approve, reject and hold decisions"
        >
          <PhotographerActivity
            entries={overview.recentlyReviewed}
            emptyText="Nothing has been reviewed yet"
            getDate={(entry) => entry.reviewedAt}
            now={now.getTime()}
          />
        </TrafficCard>
        <TrafficCard
          title="Team"
          description={`${formatCount(overview.staffTotal)} admin & sales logins`}
        >
          {overview.recentStaff.length === 0 ? (
            <EmptyState title="No staff accounts yet" />
          ) : (
            <ul className="-my-1 divide-y divide-slate-100">
              {overview.recentStaff.map((member) => (
                <li
                  key={member.id}
                  className="flex items-center gap-3 py-2.5 text-sm"
                >
                  <Avatar name={member.name} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-slate-950">
                      {member.name}
                    </p>
                    <p className="truncate text-xs text-slate-500">
                      {member.email}
                    </p>
                  </div>
                  <Badge variant="outline" className="shrink-0">
                    {ROLE_LABELS[member.role ?? "user"] ?? member.role}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
          <Link
            href={"/admin/team" as Route}
            className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-slate-700 hover:text-slate-950"
          >
            Manage staff
            <ArrowRight className="size-3.5" />
          </Link>
        </TrafficCard>
      </section>
    </div>
  );
}

/** Photographer and user sign-ups share time buckets; join them per bucket. */
function mergeSignupSeries(overview: AdminDashboardOverview) {
  const byDate = new Map<
    string,
    { date: string; photographers: number; users: number }
  >();
  const row = (date: Date) => {
    const key = date.toISOString();
    let entry = byDate.get(key);
    if (!entry) {
      entry = { date: key, photographers: 0, users: 0 };
      byDate.set(key, entry);
    }
    return entry;
  };

  for (const point of overview.photographerSignups) {
    row(point.bucket).photographers = point.count;
  }
  for (const point of overview.userSignups) {
    row(point.bucket).users = point.count;
  }

  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

function ReviewQueueCard({
  avgTurnaroundDays,
  queueCount,
  statusCountMap,
}: {
  avgTurnaroundDays: number | null;
  queueCount: number;
  statusCountMap: Map<PhotographerWorkflowStatus, number>;
}) {
  return (
    <div className="relative flex flex-col overflow-hidden rounded-lg bg-slate-950 p-5 text-white">
      <div
        aria-hidden
        className="pointer-events-none absolute -top-24 -right-20 size-64 rounded-full bg-[radial-gradient(circle,rgba(99,102,241,0.35),transparent_65%)]"
      />

      <div className="relative flex items-center gap-2.5">
        <span className="flex size-9 items-center justify-center rounded-lg bg-white/10">
          {queueCount === 0 ? (
            <CircleCheck className="size-4.5" />
          ) : (
            <Hourglass className="size-4.5" />
          )}
        </span>
        <p className="text-sm font-medium text-white/80">Review queue</p>
      </div>

      <div className="relative mt-4">
        <p className="text-4xl font-semibold tracking-tight tabular-nums">
          {formatCount(queueCount)}
        </p>
        <p className="mt-1 text-xs text-white/60">
          {queueCount === 0
            ? "All caught up. Nothing is waiting on the team."
            : avgTurnaroundDays === null
              ? "Profiles waiting on the team"
              : `Profiles waiting · ${avgTurnaroundDays.toFixed(1)} days average to review`}
        </p>
      </div>

      <ul className="relative mt-5 space-y-1.5">
        {REVIEW_QUEUE.map((step) => {
          const count = statusCountMap.get(step.status) ?? 0;
          return (
            <li key={step.status}>
              <Link
                href={`/admin/review?status=${step.status}` as Route}
                className="group flex items-center gap-3 rounded-md bg-white/5 px-3 py-2.5 transition-colors hover:bg-white/10"
              >
                <span
                  aria-hidden
                  className="size-2 shrink-0 rounded-full"
                  style={{
                    backgroundColor: PHOTOGRAPHER_STATUS_COLORS[step.status],
                  }}
                />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium">
                    {step.label}
                  </span>
                  <span className="block truncate text-xs text-white/50">
                    {step.hint}
                  </span>
                </span>
                <span className="font-mono text-sm tabular-nums">
                  {formatCount(count)}
                </span>
                <ArrowRight className="size-3.5 text-white/40 transition group-hover:translate-x-0.5 group-hover:text-white" />
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

type ActivityEntry = AdminDashboardOverview["recentlyCreated"][number];

function PhotographerActivity({
  entries,
  emptyText,
  getDate,
  now,
}: {
  entries: ActivityEntry[];
  emptyText: string;
  getDate: (entry: ActivityEntry) => Date | null;
  now: number;
}) {
  if (entries.length === 0) {
    return <EmptyState title={emptyText} />;
  }

  return (
    <ul className="-mx-2 -my-1">
      {entries.map((entry) => {
        const status = getPhotographerStatusViewModel(entry);
        return (
          <li key={entry.id}>
            <Link
              href={`/admin/photographer/${entry.id}` as Route}
              className="flex items-center gap-3 rounded-md px-2 py-2 text-sm transition-colors hover:bg-slate-50"
            >
              <Avatar name={entry.name} src={entry.avatar} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium text-slate-950">
                  {entry.name ?? "Untitled profile"}
                </p>
                <p className="truncate text-xs text-slate-500">
                  {[entry.locationCity, formatLastActive(getDate(entry), now)]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
              <Badge variant={status.badgeVariant} className="shrink-0">
                {status.label}
              </Badge>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function Avatar({ name, src }: { name: string | null; src?: string | null }) {
  return (
    <span
      className={cn(
        "flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-slate-100 text-xs font-semibold text-slate-600",
      )}
    >
      {src ? (
        // biome-ignore lint/performance/noImgElement: uploaded assets are stored on an external host
        <img src={src} alt="" className="size-full object-cover" />
      ) : (
        getProfileInitials(name)
      )}
    </span>
  );
}
