import {
  ArrowRight,
  CalendarCheck,
  Camera,
  CheckCircle2,
  FileSignature,
  Film,
  Inbox,
  IndianRupee,
  MessageSquareReply,
  MessagesSquare,
  Plus,
  TrendingUp,
  UserPlus,
  Wallet,
} from "lucide-react";
import type { Metadata, Route } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { EnquirySheet } from "@/components/studio/enquiry-sheet";
import { ProfileInsights } from "@/components/studio/profile-insights";
import {
  StatCard,
  StudioCard,
  StudioCardHeader,
  StudioPageHeader,
} from "@/components/studio/studio-ui";
import { Button } from "@/components/ui/button";
import {
  type DashboardOverviewRange,
  DEFAULT_DASHBOARD_OVERVIEW_RANGE,
  getDashboardOverviewRangeFilters,
} from "@/lib/dashboard-overview-range";
import type { SearchParamsRecord } from "@/lib/search-params";
import {
  addDays,
  enquiryStatusLabels,
  enquiryStatusStyles,
  formatDay,
  formatInr,
  formatTimeRange,
  STUDIO_TIME_ZONE,
} from "@/lib/studio";
import { cn } from "@/lib/utils";
import { getCurrentPhotographer } from "@/server/services/photographer";
import {
  type DashboardAction,
  dashboardRangeValues,
  getStudioDashboard,
  getStudioPageContext,
  listMembers,
} from "@/server/services/studio";
import { enquiryStatusValues } from "@/zod/schema/studio";

export const metadata: Metadata = { title: "Dashboard" };

const rangeLabels = {
  this_month: "This month",
  last_month: "Last month",
  quarter: "This quarter",
  year: "This year",
} as const;

const actionIcons: Record<DashboardAction["kind"], typeof Inbox> = {
  request: MessagesSquare,
  task: Film,
  reply: MessageSquareReply,
  follow_up: TrendingUp,
  crew: UserPlus,
  contract: FileSignature,
};

type DashboardRange = (typeof dashboardRangeValues)[number];

function buildDashboardHref(
  range: DashboardRange,
  insightsRange: DashboardOverviewRange,
) {
  const query = new URLSearchParams();
  if (range !== "this_month") query.set("range", range);
  if (insightsRange !== DEFAULT_DASHBOARD_OVERVIEW_RANGE) {
    query.set("insights", insightsRange);
  }
  const search = query.toString();
  return search ? `/studio?${search}` : "/studio";
}

function greeting() {
  const hour = Number(
    new Intl.DateTimeFormat("en-IN", {
      timeZone: STUDIO_TIME_ZONE,
      hour: "numeric",
      hourCycle: "h23",
    }).format(new Date()),
  );
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

export default async function StudioDashboardPage({
  searchParams,
}: {
  searchParams: Promise<SearchParamsRecord>;
}) {
  const requestHeaders = await headers();
  const { user, studio } = await getStudioPageContext(requestHeaders);
  const params = await searchParams;
  const range =
    dashboardRangeValues.find((value) => value === params.range) ??
    "this_month";
  const { range: insightsRange } = getDashboardOverviewRangeFilters({
    range: params.insights,
  });
  const [data, members, photographer] = await Promise.all([
    getStudioDashboard(studio, range),
    listMembers(user.id),
    getCurrentPhotographer(requestHeaders),
  ]);
  // Profile insights only exist once the P4U profile is live.
  const showInsights =
    !!photographer &&
    (photographer.status === "approved" || photographer.isPublished);
  const firstName = user.name.split(" ")[0] || "there";
  const weekDays = Array.from({ length: 7 }, (_, i) =>
    addDays(data.week.start, i),
  );
  const pipelineTotal = data.totals.enquiries;

  return (
    <>
      <StudioPageHeader
        eyebrow={`${formatDay(data.today, "long")} · ${studio.name}`}
        title={`${greeting()}, ${firstName}`}
        subtitle={
          <>
            You have{" "}
            <strong className="text-slate-950">
              {data.actionCount} thing{data.actionCount === 1 ? "" : "s"}
            </strong>{" "}
            to act on and{" "}
            <strong className="text-slate-950">
              {data.week.events.length} shoot
              {data.week.events.length === 1 ? "" : "s"}
            </strong>{" "}
            this week.
          </>
        }
        actions={
          <>
            <EnquirySheet
              members={members.map(({ id, name }) => ({ id, name }))}
              trigger={
                <Button variant="outline">
                  <Inbox />
                  Add enquiry
                </Button>
              }
            />
            <Button asChild>
              <Link href="/studio/projects">
                <Plus />
                New project
              </Link>
            </Button>
          </>
        }
      />

      {showInsights && (
        <section className="space-y-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-950">
              Profile insights
            </h2>
            <p className="text-sm text-muted-foreground">
              How your Photographers4U profile is performing and who's reaching
              out.
            </p>
          </div>
          <ProfileInsights
            photographerId={photographer.id}
            range={insightsRange}
            buildRangeHref={(value) => buildDashboardHref(range, value)}
          />
        </section>
      )}

      {showInsights && (
        <div className="border-t border-slate-200 pt-8">
          <h2 className="text-lg font-semibold text-slate-950">
            Studio overview
          </h2>
          <p className="text-sm text-muted-foreground">
            Enquiries, bookings, money and shoots across your studio.
          </p>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
          {dashboardRangeValues.map((value) => (
            <Link
              key={value}
              href={buildDashboardHref(value, insightsRange) as Route}
              scroll={false}
              className={cn(
                "rounded-md px-3 py-1.5 text-sm transition-colors",
                range === value
                  ? "bg-slate-950 text-white"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {rangeLabels[value]}
            </Link>
          ))}
        </div>
        <p className="text-sm text-muted-foreground">
          {formatDay(data.range.from)} – {formatDay(addDays(data.range.to, -1))}
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          icon={Inbox}
          label="Enquiries"
          value={data.totals.enquiries}
          hint={`${data.pipeline.new} still new`}
          tone="primary"
        />
        <StatCard
          icon={IndianRupee}
          label="Booked value"
          value={formatInr(data.totals.bookedValue, true)}
          hint={`${data.totals.bookings} project${data.totals.bookings === 1 ? "" : "s"} booked`}
          tone="success"
        />
        <StatCard
          icon={Wallet}
          label="Received"
          value={formatInr(data.money.received, true)}
          hint={`${formatInr(data.money.spent, true)} spent · ${data.conversion}% conversion`}
        />
        <StatCard
          icon={Camera}
          label="Shoots in next 30 days"
          value={data.totals.upcomingShoots}
          hint={`${data.totals.activeProjects} active project${data.totals.activeProjects === 1 ? "" : "s"}`}
          tone="warning"
        />
      </div>

      <StudioCard>
        <StudioCardHeader
          title="Enquiry pipeline"
          subtitle={`${rangeLabels[range]} · ${pipelineTotal} lead${pipelineTotal === 1 ? "" : "s"}, ${data.pipeline.booked} booked`}
          action={
            <Link
              href="/studio/enquiries"
              className="flex items-center gap-1 text-sm font-medium text-primary hover:underline"
            >
              Enquiries
              <ArrowRight className="size-3.5" />
            </Link>
          }
        />
        <div className="space-y-4 p-5">
          <div className="flex h-3 overflow-hidden rounded-full bg-slate-100">
            {enquiryStatusValues.map((status) =>
              data.pipeline[status] > 0 ? (
                <div
                  key={status}
                  className={enquiryStatusStyles[status].bar}
                  style={{
                    width: `${(data.pipeline[status] / pipelineTotal) * 100}%`,
                  }}
                  title={`${enquiryStatusLabels[status]}: ${data.pipeline[status]}`}
                />
              ) : null,
            )}
          </div>
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            {enquiryStatusValues.map((status) => (
              <Link
                key={status}
                href={`/studio/enquiries?status=${status}` as Route}
                className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
              >
                <span
                  className={cn(
                    "size-2 rounded-full",
                    enquiryStatusStyles[status].dot,
                  )}
                />
                {enquiryStatusLabels[status]}
                <span className="font-medium text-slate-950 tabular-nums">
                  {data.pipeline[status]}
                </span>
              </Link>
            ))}
          </div>
        </div>
      </StudioCard>

      <div className="grid gap-6 lg:grid-cols-2">
        <StudioCard>
          <StudioCardHeader
            title="Needs your action"
            subtitle="Client requests, new leads, overdue edits and crew gaps"
            action={
              data.actionCount > 0 && (
                <span className="flex size-6 items-center justify-center rounded-full bg-red-500 text-xs font-semibold text-white">
                  {data.actionCount}
                </span>
              )
            }
          />
          {data.actions.length === 0 ? (
            <div className="flex flex-col items-center gap-2 px-5 py-10 text-center">
              <CheckCircle2 className="size-8 text-emerald-500" />
              <p className="text-sm font-medium">You're all caught up</p>
              <p className="text-xs text-muted-foreground">
                New leads and staffing gaps will show up here.
              </p>
            </div>
          ) : (
            <ul className="space-y-2 p-5">
              {data.actions.map((action) => {
                const Icon = actionIcons[action.kind];
                return (
                  <li
                    key={action.id}
                    className={cn(
                      "flex items-center gap-3 rounded-lg border p-3",
                      action.kind === "reply" || action.kind === "request"
                        ? "border-red-100 bg-red-50/50"
                        : "border-slate-200",
                    )}
                  >
                    <span
                      className={cn(
                        "flex size-9 shrink-0 items-center justify-center rounded-lg",
                        action.kind === "reply" || action.kind === "request"
                          ? "bg-red-100 text-red-600"
                          : action.kind === "crew"
                            ? "bg-primary/10 text-primary"
                            : "bg-amber-100 text-amber-600",
                      )}
                    >
                      <Icon className="size-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">
                        {action.title}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {action.detail}
                      </p>
                    </div>
                    <Button asChild variant="outline" size="sm">
                      <Link href={action.href as Route}>
                        {action.kind === "crew" ? "Assign" : "Open"}
                      </Link>
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </StudioCard>

        <section className="rounded-xl bg-slate-950 p-5 text-white shadow-sm">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="font-semibold">This week</h2>
              <p className="text-xs text-white/60">
                {formatDay(data.week.start, "short")} –{" "}
                {formatDay(addDays(data.week.start, 6), "short")}
              </p>
            </div>
            <Link
              href="/studio/schedule"
              className="flex items-center gap-1 text-sm text-white/80 hover:text-white"
            >
              Crew schedule
              <ArrowRight className="size-3.5" />
            </Link>
          </div>
          <div className="mt-4 grid grid-cols-7 gap-1.5">
            {weekDays.map((day) => {
              const count = data.week.events.filter(
                (event) => event.dateKey === day,
              ).length;
              const isToday = day === data.today;

              return (
                <div
                  key={day}
                  className={cn(
                    "flex flex-col items-center rounded-lg py-2",
                    isToday ? "bg-white text-slate-950" : "bg-white/5",
                  )}
                >
                  <span
                    className={cn(
                      "text-[10px] font-medium uppercase",
                      isToday ? "text-primary" : "text-white/50",
                    )}
                  >
                    {formatDay(day, "weekday").split(" ")[0].replace(",", "")}
                  </span>
                  <span className="text-lg font-semibold leading-tight">
                    {Number(day.slice(8, 10))}
                  </span>
                  <span
                    className={cn(
                      "mt-1 size-1.5 rounded-full",
                      count > 0
                        ? isToday
                          ? "bg-primary"
                          : "bg-white"
                        : "bg-transparent",
                    )}
                  />
                </div>
              );
            })}
          </div>
          <div className="mt-4 space-y-2">
            {data.week.events.length === 0 ? (
              <p className="rounded-lg bg-white/5 px-4 py-8 text-center text-sm text-white/60">
                No shoots this week.
              </p>
            ) : (
              data.week.events.slice(0, 5).map((event) => (
                <Link
                  key={event.id}
                  href={`/studio/projects/${event.projectId}` as Route}
                  className="flex items-center justify-between gap-3 rounded-lg bg-white/5 px-3 py-2.5 transition-colors hover:bg-white/10"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">
                      {event.projectName} · {event.name}
                    </p>
                    <p className="truncate text-xs text-white/60">
                      {formatDay(event.dateKey, "weekday")}
                      {formatTimeRange(event.startTime, event.endTime) &&
                        ` · ${formatTimeRange(event.startTime, event.endTime)}`}
                      {event.venue && ` · ${event.venue}`}
                    </p>
                  </div>
                  <span
                    className={cn(
                      "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium",
                      event.openSlots > 0
                        ? "bg-amber-400/20 text-amber-300"
                        : "bg-emerald-400/20 text-emerald-300",
                    )}
                  >
                    {event.crew.length}/{event.crewNeeded} crew
                  </span>
                </Link>
              ))
            )}
          </div>
        </section>
      </div>

      <StudioCard>
        <StudioCardHeader
          title="Coming up"
          subtitle="Your next five shoots"
          action={
            <Link
              href="/studio/schedule?view=list"
              className="flex items-center gap-1 text-sm font-medium text-primary hover:underline"
            >
              Full schedule
              <ArrowRight className="size-3.5" />
            </Link>
          }
        />
        {data.nextShoots.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-5 py-10 text-center">
            <CalendarCheck className="size-8 text-slate-300" />
            <p className="text-sm text-muted-foreground">
              Nothing booked yet. Convert an enquiry or create a project to fill
              your calendar.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100 px-5 pt-2 pb-3">
            {data.nextShoots.map((event) => (
              <li key={event.id}>
                <Link
                  href={`/studio/projects/${event.projectId}` as Route}
                  className="flex items-center gap-4 py-3 hover:text-primary"
                >
                  <span className="w-24 shrink-0 text-sm font-medium">
                    {formatDay(event.dateKey, "weekday")}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-sm">
                    {event.projectName}
                    <span className="text-muted-foreground">
                      {" "}
                      · {event.name}
                    </span>
                  </span>
                  <span className="hidden text-xs text-muted-foreground sm:block">
                    {event.venue}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </StudioCard>
    </>
  );
}
