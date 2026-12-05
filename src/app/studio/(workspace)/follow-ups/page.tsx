import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import type { Metadata, Route } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import type * as React from "react";
import {
  FollowUpBoard,
  FollowUpStats,
} from "@/components/studio/follow-up-board";
import { ScheduleFollowUpDialog } from "@/components/studio/follow-up-dialogs";
import {
  FollowUpCalendar,
  FollowUpStages,
  StateLegend,
  sundayOf,
} from "@/components/studio/follow-up-views";
import { StudioPageHeader } from "@/components/studio/studio-ui";
import { Button } from "@/components/ui/button";
import type { SearchParamsRecord } from "@/lib/search-params";
import {
  addDays,
  addMonths,
  enquiryStatusLabels,
  formatDay,
  monthOf,
  shootTypeLabels,
  todayKey,
} from "@/lib/studio";
import { cn } from "@/lib/utils";
import { studioEnquiryDal } from "@/server/db/dal/studio";
import { getStudioPageContext } from "@/server/services/studio";
import {
  countDueFollowUps,
  countFollowUpStates,
  getFollowUpsInRange,
} from "@/server/services/studio-pipeline";

export const metadata: Metadata = { title: "Follow-ups" };

const VIEWS = [
  { value: "calendar", label: "Calendar" },
  { value: "stages", label: "Stages" },
  { value: "list", label: "List" },
] as const;
type View = (typeof VIEWS)[number]["value"];

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const DAY = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

function pageHref(params: { view: View; month?: string; day?: string }) {
  const query = new URLSearchParams({ view: params.view });
  if (params.month) query.set("month", params.month);
  if (params.day) query.set("day", params.day);
  return `/studio/follow-ups?${query}` as Route;
}

export default async function FollowUpsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParamsRecord>;
}) {
  const { studio } = await getStudioPageContext(await headers());
  const params = await searchParams;
  const view: View =
    VIEWS.find((option) => option.value === params.view)?.value ?? "calendar";
  const todayMonth = monthOf(todayKey());
  const day =
    typeof params.day === "string" && DAY.test(params.day) ? params.day : null;
  const month =
    typeof params.month === "string" && MONTH.test(params.month)
      ? params.month
      : day
        ? monthOf(day)
        : todayMonth;
  const monthFrom = `${month}-01`;
  const monthTo = `${addMonths(month, 1)}-01`;

  const [due, openLeads] = await Promise.all([
    countDueFollowUps(studio.id),
    studioEnquiryDal.listOpen(studio.id),
  ]);
  const clients = openLeads
    .filter((lead) => !lead.projectId)
    .sort((a, b) => b.receivedAt.getTime() - a.receivedAt.getTime())
    .map((lead) => ({
      id: lead.id,
      name: lead.name,
      contact: lead.contact,
      detail: [
        lead.shootType && shootTypeLabels[lead.shootType],
        lead.eventDate && formatDay(lead.eventDate, "short"),
        enquiryStatusLabels[lead.status],
      ]
        .filter(Boolean)
        .join(" · "),
    }));

  // Each view loads only the range it shows.
  let body: React.ReactNode;
  let showMonthNav = true;

  if (view === "stages") {
    showMonthNav = false;
    const { items, overdue } = await getFollowUpsInRange(
      studio,
      addDays(todayKey(), -30),
      addDays(todayKey(), 31),
    );
    body = (
      <>
        <StateLegend />
        <FollowUpStages items={[...overdue, ...items]} />
      </>
    );
  } else if (view === "list") {
    const data = await getFollowUpsInRange(studio, monthFrom, monthTo);
    body = (
      <>
        <FollowUpStats counts={countFollowUpStates(data.items)} />
        <FollowUpBoard board={{ month, ...data }} />
      </>
    );
  } else {
    const gridFrom = sundayOf(monthFrom);
    const { today, items } = await getFollowUpsInRange(
      studio,
      gridFrom,
      addDays(gridFrom, 42),
    );
    const selectedDay = day ?? (monthOf(today) === month ? today : monthFrom);
    body = (
      <>
        <FollowUpStats
          counts={countFollowUpStates(
            items.filter(
              (item) => item.dateKey >= monthFrom && item.dateKey < monthTo,
            ),
          )}
        />
        <StateLegend />
        <FollowUpCalendar
          month={month}
          today={today}
          items={items}
          selectedDay={selectedDay}
          dayHref={(key) =>
            pageHref({ view: "calendar", month: monthOf(key), day: key })
          }
        />
      </>
    );
  }

  return (
    <>
      <StudioPageHeader
        title="Follow-ups"
        subtitle={
          due
            ? `${due} follow-up${due === 1 ? "" : "s"} due today or overdue`
            : "You're on top of your follow-ups"
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <ScheduleFollowUpDialog
              clients={clients}
              trigger={
                <Button>
                  <Plus />
                  Schedule follow-up
                </Button>
              }
            />
            <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
              {VIEWS.map((option) => (
                <Link
                  key={option.value}
                  href={pageHref({
                    view: option.value,
                    month: option.value === "stages" ? undefined : month,
                  })}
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
            {showMonthNav && (
              <div className="inline-flex items-center gap-1">
                <Button asChild variant="outline" size="icon">
                  <Link
                    href={pageHref({ view, month: addMonths(month, -1) })}
                    aria-label="Previous month"
                  >
                    <ChevronLeft />
                  </Link>
                </Button>
                <span className="min-w-36 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-center text-sm font-medium">
                  {formatDay(monthFrom, "month")}
                </span>
                <Button asChild variant="outline" size="icon">
                  <Link
                    href={pageHref({ view, month: addMonths(month, 1) })}
                    aria-label="Next month"
                  >
                    <ChevronRight />
                  </Link>
                </Button>
                {month !== todayMonth && (
                  <Button asChild variant="ghost" size="sm">
                    <Link href={pageHref({ view })}>Today</Link>
                  </Button>
                )}
              </div>
            )}
          </div>
        }
      />
      {body}
    </>
  );
}
