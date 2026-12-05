import { CalendarCheck, Phone } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { WhatsAppGlyph } from "@/components/brand-icons";
import { Button } from "@/components/ui/button";
import { normalizePhoneNumber } from "@/lib/phone";
import {
  addDays,
  type FollowUpState,
  followUpModeLabels,
  followUpStateLabels,
  formatDay,
} from "@/lib/studio";
import { cn } from "@/lib/utils";
import type { FollowUpBoardItem } from "@/server/services/studio-pipeline";
import { FollowUpRow } from "./follow-up-board";
import { FollowUpResultDialog } from "./follow-up-dialogs";
import { EmptyState, StudioCard } from "./studio-ui";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Chip colours per state, for the calendar and stage headers. */
const STATE_CHIP: Record<FollowUpState, string> = {
  overdue: "bg-red-50 text-red-700 border-red-200",
  today: "bg-amber-50 text-amber-800 border-amber-200",
  upcoming: "bg-blue-50 text-blue-700 border-blue-200",
  done: "bg-emerald-50 text-emerald-700 border-emerald-200",
  missed: "bg-slate-100 text-slate-500 border-slate-200 line-through",
};

const STATE_DOT: Record<FollowUpState, string> = {
  overdue: "bg-red-500",
  today: "bg-amber-500",
  upcoming: "bg-blue-500",
  done: "bg-emerald-500",
  missed: "bg-slate-400",
};

/** Sunday of the week containing `key`. */
export function sundayOf(key: string) {
  const weekday = new Date(`${key}T00:00:00Z`).getUTCDay();
  return addDays(key, -weekday);
}

export function StateLegend() {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {(Object.keys(STATE_DOT) as FollowUpState[]).map((state) => (
        <span key={state} className="flex items-center gap-1.5">
          <span className={cn("size-2 rounded-full", STATE_DOT[state])} />
          {followUpStateLabels[state]}
        </span>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Calendar
// ---------------------------------------------------------------------------

const MAX_CHIPS = 3;

/**
 * Month grid of follow-ups. Each day shows its follow-ups as coloured chips;
 * picking a day lists them underneath with the Taken / Not taken actions.
 */
export function FollowUpCalendar({
  month,
  today,
  items,
  selectedDay,
  dayHref,
}: {
  month: string;
  today: string;
  /** Follow-ups for the whole visible grid (may spill into nearby months). */
  items: FollowUpBoardItem[];
  selectedDay: string;
  dayHref: (day: string) => string;
}) {
  const from = `${month}-01`;
  const gridStart = sundayOf(from);
  const byDay = new Map<string, FollowUpBoardItem[]>();
  for (const item of items) {
    byDay.set(item.dateKey, [...(byDay.get(item.dateKey) ?? []), item]);
  }

  const days: string[] = [];
  for (let day = gridStart; days.length < 42; day = addDays(day, 1)) {
    days.push(day);
  }
  // Drop a trailing week that's entirely in the next month.
  const weeks = days[35].slice(0, 7) === month ? 6 : 5;
  const visible = days.slice(0, weeks * 7);
  const selected = byDay.get(selectedDay) ?? [];

  return (
    <div className="space-y-4">
      <StudioCard className="overflow-hidden">
        <div className="overflow-x-auto">
          <div className="grid min-w-180 grid-cols-7">
            {WEEKDAYS.map((day) => (
              <div
                key={day}
                className="border-b border-slate-200 bg-slate-50/80 px-2 py-2 text-center text-xs font-medium uppercase tracking-wide text-slate-500"
              >
                {day}
              </div>
            ))}
            {visible.map((day) => {
              const inMonth = day.slice(0, 7) === month;
              const dayItems = byDay.get(day) ?? [];
              const isToday = day === today;
              const isSelected = day === selectedDay;
              const open = dayItems.filter(
                (item) => item.followUp.status === "scheduled",
              ).length;

              return (
                <Link
                  key={day}
                  href={dayHref(day) as Route}
                  scroll={false}
                  className={cn(
                    "group flex min-h-28 flex-col gap-1 border-r border-b border-slate-100 p-1.5 text-left transition-colors hover:bg-slate-50 [&:nth-child(7n)]:border-r-0",
                    !inMonth && "bg-slate-50/50",
                    isSelected && "bg-primary/5 ring-2 ring-primary ring-inset",
                  )}
                >
                  <span className="flex items-center justify-between px-0.5">
                    <span
                      className={cn(
                        "flex size-6 items-center justify-center rounded-full text-xs",
                        isToday
                          ? "bg-primary font-semibold text-primary-foreground"
                          : inMonth
                            ? "text-slate-700"
                            : "text-slate-400",
                      )}
                    >
                      {Number(day.slice(8))}
                    </span>
                    {open > 0 && (
                      <span className="text-[10px] font-medium text-slate-500">
                        {open} to do
                      </span>
                    )}
                  </span>
                  {dayItems.slice(0, MAX_CHIPS).map((item) => (
                    <span
                      key={item.followUp.id}
                      title={`${item.enquiry.name} · ${followUpModeLabels[item.followUp.mode]} · ${followUpStateLabels[item.state]}`}
                      className={cn(
                        "truncate rounded border px-1.5 py-0.5 text-[11px] leading-tight",
                        STATE_CHIP[item.state],
                      )}
                    >
                      {item.followUp.time && (
                        <span className="mr-1 tabular-nums opacity-70">
                          {item.followUp.time}
                        </span>
                      )}
                      {item.enquiry.name}
                    </span>
                  ))}
                  {dayItems.length > MAX_CHIPS && (
                    <span className="px-1 text-[11px] font-medium text-primary">
                      +{dayItems.length - MAX_CHIPS} more
                    </span>
                  )}
                </Link>
              );
            })}
          </div>
        </div>
      </StudioCard>

      <StudioCard className="p-0">
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
          <h3 className="font-semibold text-slate-950">
            {formatDay(selectedDay, "long")}
            {selectedDay === today && (
              <span className="ml-2 text-xs font-medium text-amber-700">
                Today
              </span>
            )}
          </h3>
          <span className="text-xs text-muted-foreground">
            {selected.length} follow-up{selected.length === 1 ? "" : "s"}
          </span>
        </div>
        {selected.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-muted-foreground">
            Nothing planned for this day.
          </p>
        ) : (
          <ul className="divide-y divide-slate-100 px-4">
            {selected.map((item) => (
              <FollowUpRow key={item.followUp.id} item={item} />
            ))}
          </ul>
        )}
      </StudioCard>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Stages
// ---------------------------------------------------------------------------

const STAGES: {
  state: FollowUpState;
  title: string;
  hint: string;
}[] = [
  { state: "overdue", title: "Overdue", hint: "Missed the date, still open" },
  { state: "today", title: "Due today", hint: "Call or message today" },
  { state: "upcoming", title: "Upcoming", hint: "Next 30 days" },
  { state: "done", title: "Taken", hint: "Last 30 days" },
  { state: "missed", title: "Not taken", hint: "Last 30 days" },
];

/**
 * Board of follow-ups by stage, so the photographer works left to right:
 * clear overdue, do today's, glance at what's coming, review what happened.
 */
export function FollowUpStages({ items }: { items: FollowUpBoardItem[] }) {
  if (items.length === 0) {
    return (
      <StudioCard>
        <EmptyState
          icon={CalendarCheck}
          title="No follow-ups yet"
          description="Send a quote or schedule a follow-up from any enquiry and it shows up here."
        />
      </StudioCard>
    );
  }

  return (
    <div className="-mx-1 overflow-x-auto pb-2">
      <div className="grid min-w-250 grid-cols-5 gap-3 px-1">
        {STAGES.map((stage) => {
          const cards = items.filter((item) => item.state === stage.state);
          // Most urgent first for open stages, most recent first for history.
          if (stage.state === "done" || stage.state === "missed") {
            cards.reverse();
          }
          return (
            <section
              key={stage.state}
              className="flex min-h-60 flex-col rounded-xl border border-slate-200 bg-slate-50/60"
            >
              <header className="border-b border-slate-200 px-3 py-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                    <span
                      className={cn(
                        "size-2 rounded-full",
                        STATE_DOT[stage.state],
                      )}
                    />
                    {stage.title}
                  </h3>
                  <span className="rounded-full bg-white px-2 text-xs font-medium text-slate-600 ring-1 ring-slate-200">
                    {cards.length}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  {stage.hint}
                </p>
              </header>
              <div className="flex flex-1 flex-col gap-2 p-2">
                {cards.length === 0 ? (
                  <p className="px-1 py-4 text-center text-xs text-muted-foreground">
                    Nothing here
                  </p>
                ) : (
                  cards.map((item) => (
                    <StageCard key={item.followUp.id} item={item} />
                  ))
                )}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}

function StageCard({ item }: { item: FollowUpBoardItem }) {
  const { followUp, enquiry, state } = item;
  const phone = normalizePhoneNumber(enquiry.contact);
  const open = followUp.status === "scheduled";

  return (
    <article className="rounded-lg border border-slate-200 bg-white p-3 shadow-xs">
      <div className="flex items-start justify-between gap-2">
        <Link
          href={
            `/studio/enquiries?q=${encodeURIComponent(enquiry.name)}` as Route
          }
          className="min-w-0 truncate text-sm font-medium text-slate-950 hover:text-primary"
        >
          {enquiry.name}
        </Link>
        <span className="shrink-0 rounded bg-slate-100 px-1.5 text-[10px] font-medium text-slate-600">
          #{item.attempt}
        </span>
      </div>
      <p
        className={cn(
          "mt-0.5 text-xs",
          state === "overdue"
            ? "font-medium text-red-600"
            : "text-muted-foreground",
        )}
      >
        {formatDay(item.dateKey, "weekday")}
        {followUp.time && ` · ${followUp.time}`} ·{" "}
        {followUpModeLabels[followUp.mode]}
      </p>
      {followUp.note && (
        <p className="mt-1.5 line-clamp-2 text-xs text-slate-700">
          {followUp.note}
        </p>
      )}
      {followUp.outcome && (
        <p className="mt-1.5 line-clamp-3 text-xs text-slate-700">
          → {followUp.outcome}
        </p>
      )}
      {open && (
        <div className="mt-2.5 flex items-center gap-1 border-t border-slate-100 pt-2">
          <FollowUpResultDialog
            enquiryId={enquiry.id}
            clientName={enquiry.name}
            followUp={followUp}
            trigger={
              <Button size="xs" variant="outline">
                Taken
              </Button>
            }
          />
          <FollowUpResultDialog
            enquiryId={enquiry.id}
            clientName={enquiry.name}
            followUp={followUp}
            initialResult="missed"
            trigger={
              <Button size="xs" variant="ghost" className="text-slate-600">
                Not taken
              </Button>
            }
          />
          {phone && (
            <span className="ml-auto flex">
              <Button asChild variant="ghost" size="icon-xs">
                <a href={`tel:${phone}`} aria-label={`Call ${enquiry.name}`}>
                  <Phone />
                </a>
              </Button>
              <Button asChild variant="ghost" size="icon-xs">
                <a
                  href={`https://wa.me/${phone.replace(/\D/g, "")}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`WhatsApp ${enquiry.name}`}
                >
                  <WhatsAppGlyph className="size-3" />
                </a>
              </Button>
            </span>
          )}
        </div>
      )}
    </article>
  );
}
