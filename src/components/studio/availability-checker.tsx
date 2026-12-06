"use client";

import { CalendarCheck2, CalendarX2 } from "lucide-react";
import { useId, useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { ProfileEnquiryConfig } from "@/server/services/studio-leads";
import { ProfileEnquiryButton } from "./profile-enquiry-button";

const dayFormatter = new Intl.DateTimeFormat("en-IN", {
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

function format(key: string) {
  return dayFormatter.format(new Date(`${key}T00:00:00Z`));
}

/** "Check your date" on a profile; busy days come from the studio's calendar. */
export function AvailabilityChecker({
  busy,
  from,
  to,
  photographerId,
  photographerName,
  config,
  acceptingEnquiries,
}: {
  busy: string[];
  from: string;
  to: string;
  photographerId: string;
  photographerName: string;
  config: ProfileEnquiryConfig;
  acceptingEnquiries: boolean;
}) {
  const id = useId();
  const [date, setDate] = useState("");
  const busySet = useMemo(() => new Set(busy), [busy]);
  const inRange = date >= from && date < to;
  const isBusy = inRange && busySet.has(date);

  /** Next free days after a booked one, to suggest alternatives. */
  const nearby = useMemo(() => {
    if (!isBusy) return [];
    const out: string[] = [];
    const start = new Date(`${date}T00:00:00Z`);
    for (let i = 1; i <= 14 && out.length < 3; i++) {
      const next = new Date(start.getTime() + i * 864e5)
        .toISOString()
        .slice(0, 10);
      if (next < to && !busySet.has(next)) out.push(next);
    }
    return out;
  }, [busySet, date, isBusy, to]);

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="flex-1 space-y-1.5">
          <label htmlFor={id} className="text-sm font-semibold text-slate-900">
            Check your date
          </label>
          <Input
            id={id}
            type="date"
            min={from}
            max={to}
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="h-11 rounded-xl"
          />
        </div>
        {date && inRange && !isBusy && acceptingEnquiries ? (
          <ProfileEnquiryButton
            key={date}
            photographerId={photographerId}
            photographerName={photographerName}
            config={config}
            eventDate={date}
            label="Enquire for this date"
            className="h-11 rounded-xl"
          />
        ) : null}
      </div>
      {date && inRange ? (
        <div
          aria-live="polite"
          className={cn(
            "mt-3 flex items-start gap-2 rounded-xl px-3 py-2.5 text-sm",
            isBusy
              ? "bg-amber-50 text-amber-900"
              : "bg-emerald-50 text-emerald-900",
          )}
        >
          {isBusy ? (
            <CalendarX2 className="mt-0.5 size-4 shrink-0" />
          ) : (
            <CalendarCheck2 className="mt-0.5 size-4 shrink-0" />
          )}
          <div>
            <p className="font-medium">
              {isBusy
                ? `${photographerName} is booked on ${format(date)}`
                : `${format(date)} looks free`}
            </p>
            {isBusy && nearby.length > 0 ? (
              <p className="mt-0.5 text-xs">
                Free nearby: {nearby.map(format).join(", ")}
              </p>
            ) : null}
            {!isBusy ? (
              <p className="mt-0.5 text-xs">
                Send an enquiry to confirm; dates go fast in wedding season.
              </p>
            ) : null}
          </div>
        </div>
      ) : (
        <p className="mt-2 text-xs text-slate-500">
          See if {photographerName} is free before you enquire.
        </p>
      )}
    </div>
  );
}
