import { AlertTriangle, CalendarCheck, Phone } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { WhatsAppGlyph } from "@/components/brand-icons";
import { Button } from "@/components/ui/button";
import { normalizePhoneNumber } from "@/lib/phone";
import {
  enquiryStatusLabels,
  followUpModeLabels,
  followUpStateLabels,
  followUpStateStyles,
  formatDay,
  shootTypeLabels,
} from "@/lib/studio";
import { cn } from "@/lib/utils";
import type { FollowUpBoardItem } from "@/server/services/studio-pipeline";
import { FollowUpResultDialog } from "./follow-up-dialogs";
import { EmptyState, Pill, StudioCard } from "./studio-ui";

type Board = {
  month: string;
  today: string;
  items: FollowUpBoardItem[];
  overdue: FollowUpBoardItem[];
  counts: {
    total: number;
    done: number;
    missed: number;
    pending: number;
    overdue: number;
  };
};

/** Month view of every follow-up: what's due, taken, not taken or missed. */
/** Month summary: scheduled, taken, missed, still to do. */
export function FollowUpStats({ counts }: { counts: Board["counts"] }) {
  const missedTotal = counts.missed + counts.overdue;
  const takenRate =
    counts.done + missedTotal
      ? Math.round((counts.done / (counts.done + missedTotal)) * 100)
      : null;

  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      <Stat label="Scheduled this month" value={counts.total} />
      <Stat
        label="Taken"
        value={counts.done}
        hint={takenRate !== null ? `${takenRate}% follow-through` : undefined}
        tone="text-emerald-600"
      />
      <Stat
        label="Missed"
        value={missedTotal}
        hint={
          missedTotal
            ? `${counts.missed} not taken · ${counts.overdue} overdue`
            : undefined
        }
        tone="text-red-600"
      />
      <Stat label="Still to do" value={counts.pending} tone="text-blue-600" />
    </div>
  );
}

/** List view: overdue from earlier months, then the month day by day. */
export function FollowUpBoard({ board }: { board: Omit<Board, "counts"> }) {
  const { month, today, items, overdue } = board;
  const monthLabel = formatDay(`${month}-01`, "month");

  // Group the month's list by day.
  const days = new Map<string, FollowUpBoardItem[]>();
  for (const item of items) {
    days.set(item.dateKey, [...(days.get(item.dateKey) ?? []), item]);
  }

  return (
    <div className="space-y-5">
      {overdue.length > 0 && (
        <StudioCard className="border-red-200 bg-red-50/40 p-4">
          <p className="flex items-center gap-2 text-sm font-semibold text-red-800">
            <AlertTriangle className="size-4" />
            {overdue.length} overdue from earlier months
          </p>
          <ul className="mt-3 divide-y divide-red-100">
            {overdue.map((item) => (
              <FollowUpRow key={item.followUp.id} item={item} />
            ))}
          </ul>
        </StudioCard>
      )}

      {items.length === 0 ? (
        <StudioCard>
          <EmptyState
            icon={CalendarCheck}
            title={`No follow-ups in ${monthLabel}`}
            description="Send a quote or schedule a follow-up from any enquiry and it shows up here."
          />
        </StudioCard>
      ) : (
        <div className="space-y-4">
          {[...days.entries()].map(([dateKey, dayItems]) => (
            <StudioCard key={dateKey} className="p-0">
              <div
                className={cn(
                  "flex items-center justify-between border-b border-slate-100 px-4 py-2.5",
                  dateKey === today && "bg-amber-50/70",
                )}
              >
                <p className="text-sm font-semibold text-slate-900">
                  {formatDay(dateKey, "long")}
                  {dateKey === today && (
                    <span className="ml-2 text-xs font-medium text-amber-700">
                      Today
                    </span>
                  )}
                </p>
                <span className="text-xs text-muted-foreground">
                  {dayItems.length} follow-up{dayItems.length === 1 ? "" : "s"}
                </span>
              </div>
              <ul className="divide-y divide-slate-100 px-4">
                {dayItems.map((item) => (
                  <FollowUpRow key={item.followUp.id} item={item} />
                ))}
              </ul>
            </StudioCard>
          ))}
        </div>
      )}
    </div>
  );
}

export function Stat({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: number;
  hint?: string;
  tone?: string;
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={cn("mt-1 text-xl font-semibold tabular-nums", tone)}>
        {value}
      </p>
      {hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function FollowUpRow({ item }: { item: FollowUpBoardItem }) {
  const { followUp, enquiry, state } = item;
  const phone = normalizePhoneNumber(enquiry.contact);
  const open = followUp.status === "scheduled";

  return (
    <li className="flex flex-wrap items-start justify-between gap-3 py-3">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={
              `/studio/enquiries?q=${encodeURIComponent(enquiry.name)}` as Route
            }
            title="Open enquiry"
            className="font-medium text-slate-950 hover:text-primary"
          >
            {enquiry.name}
          </Link>
          <Pill className={followUpStateStyles[state]}>
            {followUpStateLabels[state]}
          </Pill>
          <span className="text-xs text-muted-foreground">
            {followUpModeLabels[followUp.mode]}
            {followUp.time && ` · ${followUp.time}`} · follow-up #{item.attempt}
          </span>
        </div>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {[
            enquiry.shootType && shootTypeLabels[enquiry.shootType],
            enquiry.eventDate &&
              `event ${formatDay(enquiry.eventDate, "short")}`,
            enquiryStatusLabels[enquiry.status],
          ]
            .filter(Boolean)
            .join(" · ")}
          {state === "overdue" &&
            ` · was due ${formatDay(item.dateKey, "short")}`}
        </p>
        {followUp.note && (
          <p className="mt-1 text-sm text-slate-700">{followUp.note}</p>
        )}
        {followUp.outcome && (
          <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">
            → {followUp.outcome}
          </p>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {phone && open && (
          <>
            <Button asChild variant="ghost" size="icon-sm">
              <a href={`tel:${phone}`} aria-label={`Call ${enquiry.name}`}>
                <Phone />
              </a>
            </Button>
            <Button asChild variant="ghost" size="icon-sm">
              <a
                href={`https://wa.me/${phone.replace(/\D/g, "")}`}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`WhatsApp ${enquiry.name}`}
              >
                <WhatsAppGlyph className="size-4" />
              </a>
            </Button>
          </>
        )}
        {open && (
          <>
            <FollowUpResultDialog
              enquiryId={enquiry.id}
              clientName={enquiry.name}
              followUp={followUp}
              trigger={
                <Button size="sm" variant="outline">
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
                <Button size="sm" variant="ghost" className="text-slate-600">
                  Not taken
                </Button>
              }
            />
          </>
        )}
      </div>
    </li>
  );
}
