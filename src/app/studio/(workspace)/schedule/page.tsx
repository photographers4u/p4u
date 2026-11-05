import {
  AlertTriangle,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import type { Metadata, Route } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import {
  EmptyState,
  Pill,
  StudioCard,
  StudioCardHeader,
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
  formatTimeRange,
  getInitials,
  memberRoleLabels,
  startOfWeek,
  todayKey,
} from "@/lib/studio";
import { cn } from "@/lib/utils";
import {
  getScheduleData,
  getStudioPageContext,
  type ScheduledEvent,
} from "@/server/services/studio";

export const metadata: Metadata = { title: "Crew schedule" };

const VIEWS = [
  { value: "month", label: "Month" },
  { value: "list", label: "List" },
  { value: "crew", label: "By crew" },
] as const;
type View = (typeof VIEWS)[number]["value"];

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function monthBounds(month: string) {
  const [year, m] = month.split("-").map(Number);
  const first = new Date(Date.UTC(year, m - 1, 1));
  const next = new Date(Date.UTC(year, m, 1));
  const prev = new Date(Date.UTC(year, m - 2, 1));
  const key = (date: Date) => date.toISOString().slice(0, 10);
  return {
    from: key(first),
    to: key(next),
    prevMonth: key(prev).slice(0, 7),
    nextMonth: key(next).slice(0, 7),
  };
}

function href(view: View, month: string) {
  return `/studio/schedule?view=${view}&month=${month}` as Route;
}

function EventChip({ event }: { event: ScheduledEvent }) {
  return (
    <Link
      href={`/studio/projects/${event.projectId}` as Route}
      title={`${event.projectName} · ${event.name}`}
      className={cn(
        "block truncate rounded-md px-1.5 py-1 text-[11px] font-medium leading-tight transition-colors",
        event.openSlots > 0
          ? "bg-amber-50 text-amber-800 hover:bg-amber-100"
          : "bg-primary/10 text-primary hover:bg-primary/15",
      )}
    >
      {event.startTime && (
        <span className="mr-1 opacity-70">{event.startTime}</span>
      )}
      {event.projectName} · {event.name}
    </Link>
  );
}

export default async function StudioSchedulePage({
  searchParams,
}: {
  searchParams: Promise<SearchParamsRecord>;
}) {
  const { user } = await getStudioPageContext(await headers());
  const params = await searchParams;
  const today = todayKey();
  const view: View =
    VIEWS.find((option) => option.value === params.view)?.value ?? "month";
  const month =
    typeof params.month === "string" && /^\d{4}-\d{2}$/.test(params.month)
      ? params.month
      : today.slice(0, 7);
  const { from, to, prevMonth, nextMonth } = monthBounds(month);

  // The month grid shows whole weeks, so fetch from the first visible Monday.
  const gridStart = startOfWeek(from);
  const gridEnd = addDays(startOfWeek(addDays(to, -1)), 7);
  const { events, understaffed, members } = await getScheduleData(
    user.id,
    gridStart,
    gridEnd,
  );
  const monthEvents = events.filter(
    (event) => event.dateKey >= from && event.dateKey < to,
  );
  const memberName = new Map(members.map((m) => [m.id, m.name]));

  const byDay = new Map<string, ScheduledEvent[]>();
  for (const event of events) {
    byDay.set(event.dateKey, [...(byDay.get(event.dateKey) ?? []), event]);
  }

  const gridDays: string[] = [];
  for (let day = gridStart; day < gridEnd; day = addDays(day, 1)) {
    gridDays.push(day);
  }

  return (
    <>
      <StudioPageHeader
        title="Crew schedule"
        subtitle="Every event across every project, and who's shooting it."
        actions={
          <>
            <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
              {VIEWS.map((option) => (
                <Link
                  key={option.value}
                  href={href(option.value, month)}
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
                <Link href={href(view, prevMonth)} aria-label="Previous month">
                  <ChevronLeft />
                </Link>
              </Button>
              <span className="min-w-36 text-center text-sm font-medium">
                {formatDay(from, "month")}
              </span>
              <Button asChild variant="outline" size="icon">
                <Link href={href(view, nextMonth)} aria-label="Next month">
                  <ChevronRight />
                </Link>
              </Button>
              {month !== today.slice(0, 7) && (
                <Button asChild variant="ghost" size="sm">
                  <Link href={href(view, today.slice(0, 7))}>Today</Link>
                </Button>
              )}
            </div>
          </>
        }
      />

      {view === "month" && (
        <StudioCard className="overflow-hidden">
          <div className="overflow-x-auto">
            <div className="grid min-w-[760px] grid-cols-7">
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
                      "min-h-28 space-y-1 border-r border-b border-slate-100 p-1.5 [&:nth-child(7n)]:border-r-0",
                      !inMonth && "bg-slate-50/60",
                      day === today && "bg-primary/[0.04]",
                    )}
                  >
                    <div className="flex justify-end">
                      <span
                        className={cn(
                          "flex size-6 items-center justify-center rounded-full text-xs",
                          day === today
                            ? "bg-primary font-semibold text-primary-foreground"
                            : inMonth
                              ? "text-slate-700"
                              : "text-slate-400",
                        )}
                      >
                        {Number(day.slice(8, 10))}
                      </span>
                    </div>
                    {dayEvents.slice(0, 3).map((event) => (
                      <EventChip key={event.id} event={event} />
                    ))}
                    {dayEvents.length > 3 && (
                      <Link
                        href={href("list", month)}
                        className="block px-1.5 text-[11px] text-muted-foreground hover:text-foreground"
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

      {view === "list" &&
        (monthEvents.length === 0 ? (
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
              {monthEvents.map((event) => (
                <tr key={event.id} className="hover:bg-slate-50/60">
                  <Td className="whitespace-nowrap">
                    <div className="font-medium">
                      {formatDay(event.dateKey, "weekday")}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {formatTimeRange(event.startTime, event.endTime) ||
                        "Time TBC"}
                    </div>
                  </Td>
                  <Td>
                    <Link
                      href={`/studio/projects/${event.projectId}` as Route}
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
                        <Pill className="bg-amber-50 text-amber-700 ring-amber-600/15">
                          {event.openSlots} open
                        </Pill>
                      )}
                    </div>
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
                const booked = monthEvents.filter((event) =>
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

      <StudioCard>
        <StudioCardHeader
          title={
            <span className="flex items-center gap-2">
              Needs crew
              {understaffed.length > 0 && (
                <span className="rounded-full bg-amber-100 px-2 text-xs font-medium text-amber-700">
                  {understaffed.length}
                </span>
              )}
            </span>
          }
          subtitle="Upcoming events with open crew slots"
        />
        {understaffed.length === 0 ? (
          <p className="px-5 py-6 text-sm text-muted-foreground">
            Every upcoming event is fully staffed.
          </p>
        ) : (
          <ul className="divide-y divide-slate-100 px-5 pt-2 pb-3">
            {understaffed.slice(0, 10).map((event) => (
              <li
                key={event.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <div className="flex items-center gap-3">
                  <AlertTriangle className="size-4 text-amber-500" />
                  <div>
                    <p className="text-sm font-medium">
                      {event.projectName} · {event.name}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {formatDay(event.dateKey, "weekday")}
                      {event.startTime && ` · ${event.startTime}`} ·{" "}
                      {event.crew.length}/{event.crewNeeded} assigned
                    </p>
                  </div>
                </div>
                <Button asChild variant="outline" size="sm">
                  <Link href={`/studio/projects/${event.projectId}` as Route}>
                    Assign crew
                  </Link>
                </Button>
              </li>
            ))}
          </ul>
        )}
      </StudioCard>
    </>
  );
}
