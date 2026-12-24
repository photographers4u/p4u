"use client";

import { CalendarOff, Loader2, Trash2 } from "lucide-react";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { apiClient } from "@/lib/api-client";
import { formatDay } from "@/lib/studio";
import { cn } from "@/lib/utils";
import type { StudioAvailability } from "@/server/services/studio-availability";
import { useStudioAction } from "./studio-form";

/**
 * Days off and the "show booked dates on my profile" switch. Shoot days
 * from projects count as booked on their own.
 */
export function AvailabilityDialog({
  availability,
  today,
}: {
  availability: StudioAvailability;
  today: string;
}) {
  const ids = { date: useId(), note: useId() };
  const { run, isPending } = useStudioAction();
  const [date, setDate] = useState("");
  const [note, setNote] = useState("");
  const shootDays = availability.shootDays.length;

  async function add(event: React.FormEvent) {
    event.preventDefault();
    if (!date) return;
    const ok = await run(
      () =>
        apiClient.studio.availability.blocks.$post({
          json: { date, note: note.trim() || null },
        }),
      { success: `${formatDay(new Date(`${date}T00:00:00Z`))} marked as off` },
    );
    if (ok) {
      setDate("");
      setNote("");
    }
  }

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline">
          <CalendarOff />
          Availability
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-lg">
        <DialogTitle>Availability</DialogTitle>
        <DialogDescription>
          Clients can check your dates on your Photographers4U profile and in
          search. They see only “booked” or “available”, never project details.
        </DialogDescription>

        <button
          type="button"
          role="switch"
          aria-checked={availability.public}
          disabled={isPending}
          onClick={() =>
            run(
              () =>
                apiClient.studio.availability.$put({
                  json: { public: !availability.public },
                }),
              {
                success: availability.public
                  ? "Dates hidden from your profile"
                  : "Clients can now check your dates",
              },
            )
          }
          className="flex w-full items-center justify-between gap-3 rounded-xl border border-slate-200 p-3 text-left disabled:opacity-60"
        >
          <span>
            <span className="block text-sm font-medium">
              Show booked dates on my profile
            </span>
            <span className="block text-xs text-muted-foreground">
              {shootDays} upcoming shoot day{shootDays === 1 ? "" : "s"} from
              your projects count as booked.
            </span>
          </span>
          <span
            aria-hidden
            className={cn(
              "relative h-6 w-10 shrink-0 rounded-full transition-colors",
              availability.public ? "bg-emerald-500" : "bg-slate-300",
            )}
          >
            <span
              className={cn(
                "absolute top-0.5 left-0.5 size-5 rounded-full bg-white shadow-sm transition-transform",
                availability.public && "translate-x-4",
              )}
            />
          </span>
        </button>

        <form onSubmit={add} className="space-y-2">
          <p className="text-sm font-medium">Mark a day off</p>
          <div className="grid gap-2 sm:grid-cols-[160px_minmax(0,1fr)_auto]">
            <label htmlFor={ids.date} className="sr-only">
              Date
            </label>
            <Input
              id={ids.date}
              type="date"
              min={today}
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
            />
            <label htmlFor={ids.note} className="sr-only">
              Note (only you see this)
            </label>
            <Input
              id={ids.note}
              value={note}
              onChange={(e) => setNote(e.target.value.slice(0, 80))}
              placeholder="Note, only you see it"
            />
            <Button type="submit" disabled={isPending || !date}>
              {isPending && <Loader2 className="animate-spin" />}
              Add
            </Button>
          </div>
        </form>

        {availability.blocks.length > 0 ? (
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
            {availability.blocks.map((block) => (
              <li
                key={block.date}
                className="flex items-center justify-between gap-2 px-3 py-2 text-sm"
              >
                <span>
                  <span className="font-medium">
                    {formatDay(new Date(`${block.date}T00:00:00Z`), "long")}
                  </span>
                  {block.note && (
                    <span className="text-muted-foreground">
                      {" "}
                      · {block.note}
                    </span>
                  )}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label="Remove day off"
                  disabled={isPending}
                  onClick={() =>
                    run(() =>
                      apiClient.studio.availability.blocks[":date"].$delete({
                        param: { date: block.date },
                      }),
                    )
                  }
                >
                  <Trash2 />
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-muted-foreground">No days off marked.</p>
        )}
      </DialogContent>
    </Dialog>
  );
}
