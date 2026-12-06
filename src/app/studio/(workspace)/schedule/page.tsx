import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  MapPin,
} from "lucide-react";
import type { Metadata, Route } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { AvailabilityDialog } from "@/components/studio/availability-dialog";
import { CalendarFeedDialog } from "@/components/studio/calendar-feed-dialog";
import {
  EmptyState,
  Pill,
  StudioCard,
  StudioPageHeader,
  TableShell,
  Td,
  Th,
} from "@/components/studio/studio-ui";
import { Button } from "@/components/ui/button";
import type { SearchParamsRecord } from "@/lib/search-params";
import {
  addDays,
  formatDay,
  getInitials,
  memberRoleLabels,
  todayKey,
} from "@/lib/studio";
import { studioCan } from "@/lib/studio-permissions";
import { cn } from "@/lib/utils";
import {
  getScheduleData,
  getStudioPageContext,
  type ScheduledEvent,
} from "@/server/services/studio";
import { getStudioAvailability } from "@/server/services/studio-availability";

export const metadata: Metadata = { title: "Crew scheduling" };

const VIEWS = [
  { value: "month", label: "Month" },
  { value: "week", label: "Week" },
  { value: "day", label: "Day" },
  { value: "list", label: "List" },
  { value: "crew", label: "By crew" },
] as const;
type View = (typeof VIEWS)[number]["value"];

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

/** Monday of the week containing `key` (matches the dashboard's weeks). */
function mondayOf(key: string) {
  const weekday = new Date(`${key}T00:00:00Z`).getUTCDay();
  return addDays(key, -((weekday + 6) % 7));
}

function monthStart(key: string) {
  return `${key.slice(0, 7)}-01`;
}

function shiftMonth(key: string, months: number) {
  const [year, month] = key.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1 + months, 1))
    .toISOString()
    .slice(0, 10);
}

/** The visible range [from, to) and neighbours for the current view. */
function rangeFor(view: View, anchor: string) {
  if (view === "week") {
    const from = mondayOf(anchor);
    return {
      from,
      to: addDays(from, 7),
      prev: addDays(from, -7),
      next: addDays(from, 7),
      label: `${formatDay(from, "short")} – ${formatDay(addDays(from, 6), "medium")}`,
    };
  }
  if (view === "day") {
    return {
      from: anchor,
      to: addDays(anchor, 1),
      prev: addDays(anchor, -1),
      next: addDays(anchor, 1),
      label: formatDay(anchor, "long"),
    };
  }
  const from = monthStart(anchor);
  return {
    from,
    to: shiftMonth(from, 1),
    prev: shiftMonth(from, -1),
    next: shiftMonth(from, 1),
    label: formatDay(from, "month"),
  };
}

function href(view: View, date: string) {
  return `/studio/schedule?view=${view}&date=${date}` as Route;
}

/** "18:30" -> "6:30p", "08:00" -> "8a". */
function shortTime(time: string | null) {
  if (!time) return null;
  const [h, m] = time.split(":").map(Number);
  const hour = h % 12 === 0 ? 12 : h % 12;
  return `${hour}${m ? `:${String(m).padStart(2, "0")}` : ""}${h < 12 ? "a" : "p"}`;
}

function timeRange(event: ScheduledEvent) {
  const start = shortTime(event.startTime);
  const end = shortTime(event.endTime);
  return start && end ? `${start} – ${end}` : (start ?? end ?? "Time TBC");
}

function needsCrew(event: ScheduledEvent) {
  return event.openSlots > 0 || event.crew.length === 0;
}

/** Members without project access open the day in the schedule instead. */
function projectHref(event: ScheduledEvent, canOpenProject = true) {
  return canOpenProject
    ? (`/studio/projects/${event.projectId}?tab=schedule` as Route)
    : href("day", event.dateKey);
}

function EventChip({
  event,
  today,
  canOpenProject,
}: {
  event: ScheduledEvent;
  today: string;
  canOpenProject: boolean;
}) {
  const time = shortTime(event.startTime);
  return (
    <Link
      href={projectHref(event, canOpenProject)}
      title={`${event.projectName} · ${event.name}${needsCrew(event) ? " · needs crew" : ""}`}
      className={cn(
        "flex items-center gap-1.5 truncate rounded px-1 py-0.5 text-[11px] leading-tight transition-colors hover:bg-slate-100",
        event.dateKey < today && "opacity-60",
      )}
    >
      <span
        className={cn(
          "size-1.5 shrink-0 rounded-full",
          needsCrew(event) ? "bg-red-500" : "bg-emerald-500",
        )}
      />
      {time && <span className="shrink-0 text-muted-foreground">{time}</span>}
      <span
        className={cn(
          "truncate font-medium",
          needsCrew(event) ? "text-red-700" : "text-slate-900",
        )}
      >
        {event.name}
      </span>
    </Link>
  );
}

function CrewPills({
  event,
  memberName,
}: {
  event: ScheduledEvent;
  memberName: Map<string, string>;
}) {
  return (
    <div className="flex flex-wrap gap-1">
      {event.crew.map((crew) => (
        <Pill
          key={crew.memberId}
          className="bg-white text-slate-700 ring-slate-200"
        >
          {memberName.get(crew.memberId) ?? "Removed"}
        </Pill>
      ))}
      {event.openSlots > 0 && (
        <Pill className="bg-red-50 text-red-700 ring-red-600/15">
          {event.openSlots} open
        </Pill>
      )}
      {event.crew.length === 0 && event.openSlots === 0 && (
        <Pill className="bg-red-50 text-red-700 ring-red-600/15">No crew</Pill>
      )}
    </div>
  );
}

export default async function StudioSchedulePage({
  searchParams,
}: {
  searchParams: Promise<SearchParamsRecord>;
}) {
  const { user, studio, access } = await getStudioPageContext(
    await headers(),
    "schedule.view",
  );
  const canManage = studioCan(access.role, "studio.manage");
  const params = await searchParams;
  const today = todayKey();
  const view: View =
    VIEWS.find((option) => option.value === params.view)?.value ?? "month";
  // `date` anchors every view; `month` (YYYY-MM) is kept for old links.
  const anchor =
    typeof params.date === "string" && DATE_KEY.test(params.date)
      ? params.date
      : typeof params.month === "string" && /^\d{4}-\d{2}$/.test(params.month)
        ? `${params.month}-01`
        : today;
  const { from, to, prev, next, label } = rangeFor(view, anchor);

  // Month grid shows whole Monday-first weeks.
  const fetchFrom = view === "month" ? mondayOf(from) : from;
  const fetchTo = view === "month" ? addDays(mondayOf(addDays(to, -1)), 7) : to;
  const [{ events, unassigned, members }, availability] = await Promise.all([
    getScheduleData(user.id, fetchFrom, fetchTo),
    getStudioAvailability(studio.id),
  ]);
  const rangeEvents = events.filter(
    (event) => event.dateKey >= from && event.dateKey < to,
  );
  const memberName = new Map(members.map((m) => [m.id, m.name]));

  const byDay = new Map<string, ScheduledEvent[]>();
  for (const event of events) {
    byDay.set(event.dateKey, [...(byDay.get(event.dateKey) ?? []), event]);
  }

  const gridDays: string[] = [];
  for (let day = fetchFrom; day < fetchTo; day = addDays(day, 1)) {
    gridDays.push(day);
  }
  const inPeriod = today >= from && today < to;
  const exportHref =
    `/studio/schedule/export?from=${fetchFrom}&to=${fetchTo}` as Route;

  return (
    <>
      <StudioPageHeader
        title="Crew scheduling"
        subtitle="Every event across every project, and who's working it."
        actions={
          <>
            <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
              {VIEWS.map((option) => (
                <Link
                  key={option.value}
                  href={href(option.value, anchor)}
                  className={cn(
                    "rounded-md px-3 py-1.5 text-sm transition-colors",
                    view === option.value
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {option.label}
                </Link>
              ))}
            </div>
            <div className="inline-flex items-center gap-1">
              <Button asChild variant="outline" size="icon">
                <Link href={href(view, prev)} aria-label="Previous">
                  <ChevronLeft />
                </Link>
              </Button>
              <span className="min-w-40 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-center text-sm font-medium">
                {label}
              </span>
              <Button asChild variant="outline" size="icon">
                <Link href={href(view, next)} aria-label="Next">
                  <ChevronRight />
                </Link>
              </Button>
              {!inPeriod && (
                <Button asChild variant="ghost" size="sm">
                  <Link href={href(view, today)}>Today</Link>
                </Button>
              )}
            </div>
            {studioCan(access.role, "settings.manage") ? (
              <AvailabilityDialog availability={availability} today={today} />
            ) : null}
            {canManage ? <CalendarFeedDialog /> : null}
            <Button asChild variant="outline">
              <a href={exportHref} download>
                <Download />
                Export CSV
              </a>
            </Button>
          </>
        }
      />

      {view === "month" && (
        <StudioCard className="overflow-hidden">
          <div className="overflow-x-auto">
            <div className="grid min-w-190 grid-cols-7">
              {WEEKDAYS.map((day) => (
                <div
                  key={day}
                  className="border-b border-slate-200 bg-slate-50/80 px-2 py-2 text-center text-xs font-medium uppercase tracking-wide text-slate-500"
                >
                  {day}
                </div>
              ))}
              {gridDays.map((day) => {
                const inMonth = day >= from && day < to;
                const dayEvents = byDay.get(day) ?? [];

                return (
                  <div
                    key={day}
                    className={cn(
                      "min-h-24 space-y-0.5 border-r border-b border-slate-100 p-1.5 nth-[7n]:border-r-0",
                      day === today && "bg-primary/6",
                    )}
                  >
                    <div className="flex justify-end">
                      <Link
                        href={href("day", day)}
                        className={cn(
                          "flex size-6 items-center justify-center rounded-full text-xs hover:bg-slate-100",
                          day === today
                            ? "bg-primary font-semibold text-primary-foreground hover:bg-primary"
                            : inMonth
                              ? "text-slate-700"
                              : "text-slate-300",
                        )}
                      >
                        {Number(day.slice(8, 10))}
                      </Link>
                    </div>
                    {dayEvents.slice(0, 3).map((event) => (
                      <EventChip
                        key={event.id}
                        event={event}
                        today={today}
                        canOpenProject={canManage}
                      />
                    ))}
                    {dayEvents.length > 3 && (
                      <Link
                        href={href("day", day)}
                        className="block px-1 text-[11px] text-muted-foreground hover:text-foreground"
                      >
                        +{dayEvents.length - 3} more
                      </Link>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </StudioCard>
      )}

      {view === "week" && (
        <StudioCard className="overflow-hidden">
          <div className="overflow-x-auto">
            <div className="grid min-w-215 grid-cols-7">
              {gridDays.map((day, index) => {
                const dayEvents = byDay.get(day) ?? [];
                return (
                  <div
                    key={day}
                    className={cn(
                      "min-h-80 border-r border-slate-100 last:border-r-0",
                      day === today && "bg-primary/4",
                    )}
                  >
                    <Link
                      href={href("day", day)}
                      className="flex items-baseline justify-between border-b border-slate-200 bg-slate-50/80 px-2.5 py-2 hover:bg-slate-100"
                    >
                      <span className="text-xs font-medium uppercase tracking-wide text-slate-500">
                        {WEEKDAYS[index]}
                      </span>
                      <span
                        className={cn(
                          "text-sm font-semibold",
                          day === today ? "text-primary" : "text-slate-800",
                        )}
                      >
                        {Number(day.slice(8, 10))}
                      </span>
                    </Link>
                    <div className="space-y-1.5 p-1.5">
                      {dayEvents.map((event) => (
                        <Link
                          key={event.id}
                          href={projectHref(event, canManage)}
                          className={cn(
                            "block rounded-lg border-l-[3px] bg-white p-2 shadow-xs ring-1 ring-slate-200 transition-colors hover:bg-slate-50",
                            needsCrew(event)
                              ? "border-l-red-500"
                              : "border-l-emerald-500",
                            event.dateKey < today && "opacity-60",
                          )}
                        >
                          <p className="text-[11px] text-muted-foreground">
                            {timeRange(event)}
                          </p>
                          <p className="truncate text-xs font-semibold text-slate-900">
                            {event.name}
                          </p>
                          <p className="truncate text-[11px] text-muted-foreground">
                            {event.projectName}
                          </p>
                          <p
                            className={cn(
                              "mt-1 text-[10px] font-medium",
                              needsCrew(event)
                                ? "text-red-600"
                                : "text-emerald-600",
                            )}
                          >
                            {event.crew.length}/
                            {Math.max(event.crewNeeded, event.crew.length)} crew
                          </p>
                        </Link>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </StudioCard>
      )}

      {view === "day" &&
        (rangeEvents.length === 0 ? (
          <EmptyState
            className="rounded-xl border border-dashed border-slate-300 bg-white"
            icon={CalendarDays}
            title="Nothing scheduled"
            description="No events on this day."
          />
        ) : (
          <div className="space-y-3">
            {rangeEvents.map((event) => (
              <StudioCard
                key={event.id}
                className={cn(
                  "flex flex-wrap items-start justify-between gap-4 border-l-4 p-4",
                  needsCrew(event)
                    ? "border-l-red-500"
                    : "border-l-emerald-500",
                )}
              >
                <div className="min-w-0 space-y-1">
                  <p className="font-semibold text-slate-950">{event.name}</p>
                  <p className="text-sm text-muted-foreground">
                    {event.projectName} · {event.clientName}
                  </p>
                  <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    <span className="flex items-center gap-1">
                      <Clock className="size-3" />
                      {timeRange(event)}
                    </span>
                    {event.venue && (
                      <span className="flex items-center gap-1">
                        <MapPin className="size-3" />
                        {event.venue}
                      </span>
                    )}
                  </p>
                  <div className="pt-1">
                    <CrewPills event={event} memberName={memberName} />
                  </div>
                </div>
                <Button asChild variant="outline" size="sm">
                  <Link href={projectHref(event, canManage)}>
                    {!canManage
                      ? "View day"
                      : needsCrew(event)
                        ? "Assign crew"
                        : "Open project"}
                  </Link>
                </Button>
              </StudioCard>
            ))}
          </div>
        ))}

      {view === "list" &&
        (rangeEvents.length === 0 ? (
          <EmptyState
            className="rounded-xl border border-dashed border-slate-300 bg-white"
            icon={CalendarDays}
            title="No events this month"
            description="Events you add to projects show up here."
          />
        ) : (
          <TableShell>
            <thead>
              <tr>
                <Th>Date</Th>
                <Th>Event</Th>
                <Th>Venue</Th>
                <Th>Crew</Th>
              </tr>
            </thead>
            <tbody>
              {rangeEvents.map((event) => (
                <tr key={event.id} className="hover:bg-slate-50/60">
                  <Td className="whitespace-nowrap">
                    <div className="font-medium">
                      {formatDay(event.dateKey, "weekday")}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {timeRange(event)}
                    </div>
                  </Td>
                  <Td>
                    <Link
                      href={projectHref(event, canManage)}
                      className="font-medium text-slate-950 hover:text-primary"
                    >
                      {event.projectName}
                    </Link>
                    <div className="text-xs text-muted-foreground">
                      {event.name}
                    </div>
                  </Td>
                  <Td className="text-muted-foreground">
                    {event.venue ?? "—"}
                  </Td>
                  <Td>
                    <CrewPills event={event} memberName={memberName} />
                  </Td>
                </tr>
              ))}
            </tbody>
          </TableShell>
        ))}

      {view === "crew" &&
        (members.length === 0 ? (
          <EmptyState
            className="rounded-xl border border-dashed border-slate-300 bg-white"
            icon={CalendarDays}
            title="No team yet"
            description="Add people on the Team page to see who's free."
          />
        ) : (
          <TableShell>
            <thead>
              <tr>
                <Th>Member</Th>
                <Th className="text-right">Shoots</Th>
                <Th>Booked on</Th>
              </tr>
            </thead>
            <tbody>
              {members.map((member) => {
                const booked = rangeEvents.filter((event) =>
                  event.crew.some((crew) => crew.memberId === member.id),
                );

                return (
                  <tr key={member.id} className="hover:bg-slate-50/60">
                    <Td>
                      <div className="flex items-center gap-3">
                        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                          {getInitials(member.name)}
                        </span>
                        <div>
                          <div className="font-medium">{member.name}</div>
                          <div className="text-xs text-muted-foreground">
                            {memberRoleLabels[member.role]}
                          </div>
                        </div>
                      </div>
                    </Td>
                    <Td className="text-right tabular-nums">{booked.length}</Td>
                    <Td>
                      {booked.length === 0 ? (
                        <span className="text-sm text-emerald-600">
                          Free all month
                        </span>
                      ) : (
                        <div className="flex flex-wrap gap-1">
                          {booked.map((event) => (
                            <Pill
                              key={event.id}
                              className="bg-primary/5 text-primary ring-primary/15"
                            >
                              {formatDay(event.dateKey, "short")} ·{" "}
                              {event.projectName}
                            </Pill>
                          ))}
                        </div>
                      )}
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </TableShell>
        ))}

      <StudioCard className="overflow-hidden">
        <div className="flex items-center gap-2 px-5 pt-5 pb-3">
          <h2 className="font-semibold text-slate-950">Unassigned events</h2>
          <span
            className={cn(
              "rounded-full px-2 text-xs font-medium",
              unassigned.length
                ? "bg-red-100 text-red-700"
                : "bg-emerald-100 text-emerald-700",
            )}
          >
            {unassigned.length}
          </span>
          <span className="text-xs text-muted-foreground">
            · upcoming events still missing crew
          </span>
        </div>
        {unassigned.length === 0 ? (
          <p className="px-5 pb-6 text-sm text-muted-foreground">
            Every upcoming event is fully staffed.
          </p>
        ) : (
          <div className="max-h-96 overflow-auto">
            <table className="w-full min-w-160 text-left text-sm">
              <thead className="sticky top-0">
                <tr>
                  <Th>Project</Th>
                  <Th>Event</Th>
                  <Th>Date &amp; time</Th>
                  <Th>Status</Th>
                </tr>
              </thead>
              <tbody>
                {unassigned.map((event) => (
                  <tr key={event.id} className="group hover:bg-slate-50/60">
                    <Td className="font-medium text-slate-950">
                      <Link
                        href={projectHref(event, canManage)}
                        className="hover:text-primary"
                      >
                        {event.projectName}
                      </Link>
                    </Td>
                    <Td>{event.name}</Td>
                    <Td className="whitespace-nowrap text-muted-foreground">
                      {formatDay(event.dateKey)} ·{" "}
                      {event.startTime && event.endTime
                        ? `${event.startTime}–${event.endTime}`
                        : (event.startTime ?? "Time TBC")}
                    </Td>
                    <Td>
                      {event.crew.length === 0 ? (
                        <Pill
                          className="bg-red-50 text-red-700 ring-red-600/15"
                          dotClassName="bg-red-500"
                        >
                          Pending
                        </Pill>
                      ) : (
                        <Pill
                          className="bg-amber-50 text-amber-700 ring-amber-600/15"
                          dotClassName="bg-amber-500"
                        >
                          {event.crew.length}/{event.crewNeeded} assigned
                        </Pill>
                      )}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </StudioCard>
    </>
  );
}
