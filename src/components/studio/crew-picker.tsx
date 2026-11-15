"use client";

import { AlertTriangle, Check } from "lucide-react";
import type * as React from "react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { apiClient } from "@/lib/api-client";
import {
  formatDay,
  getInitials,
  isMemberActive,
  memberRoleLabels,
  memberTypeLabels,
} from "@/lib/studio";
import { cn } from "@/lib/utils";
import type { StudioMemberRecord } from "@/server/db/dal/studio";
import type { StudioProjectEvent } from "@/server/db/schema";
import { useStudioAction } from "./studio-form";

export function CrewPicker({
  projectId,
  event,
  members,
  busy,
  trigger,
}: {
  projectId: string;
  event: StudioProjectEvent;
  members: StudioMemberRecord[];
  /** memberId -> other events that member already works on this day. */
  busy: Record<string, string[]>;
  trigger: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(
    () => new Set(event.crew.map((crew) => crew.memberId)),
  );
  const { run, isPending } = useStudioAction();

  function toggle(memberId: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(memberId)) next.delete(memberId);
      else next.add(memberId);
      return next;
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (nextOpen) {
          setSelected(new Set(event.crew.map((crew) => crew.memberId)));
        }
        setOpen(nextOpen);
      }}
    >
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-w-[calc(100%-2rem)] sm:max-w-md">
        <div className="space-y-1.5">
          <DialogTitle>Assign crew · {event.name}</DialogTitle>
          <DialogDescription>
            {formatDay(event.date, "long")} · {selected.size} of{" "}
            {event.crewNeeded} needed
          </DialogDescription>
        </div>

        {members.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            Add people on the Team page first.
          </p>
        ) : (
          <ul className="-mx-2 max-h-80 space-y-1 overflow-y-auto px-2">
            {members
              .filter(
                (member) =>
                  isMemberActive(member) ||
                  event.crew.some((crew) => crew.memberId === member.id),
              )
              .map((member) => {
                const isSelected = selected.has(member.id);
                const conflicts = busy[member.id] ?? [];

                return (
                  <li key={member.id}>
                    <button
                      type="button"
                      onClick={() => toggle(member.id)}
                      className={cn(
                        "flex w-full items-center gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors",
                        isSelected
                          ? "border-primary bg-primary/5"
                          : "border-transparent hover:bg-slate-50",
                      )}
                    >
                      <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold text-slate-600">
                        {getInitials(member.name)}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">
                          {member.name}
                        </span>
                        <span className="block text-xs text-muted-foreground">
                          {memberRoleLabels[member.role]} ·{" "}
                          {memberTypeLabels[member.type]}
                        </span>
                        {conflicts.length > 0 && (
                          <span className="mt-0.5 flex items-center gap-1 text-xs text-amber-600">
                            <AlertTriangle className="size-3" />
                            Also on {conflicts.join(", ")}
                          </span>
                        )}
                      </span>
                      <span
                        className={cn(
                          "flex size-5 items-center justify-center rounded-md border",
                          isSelected
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-slate-300",
                        )}
                      >
                        {isSelected && <Check className="size-3.5" />}
                      </span>
                    </button>
                  </li>
                );
              })}
          </ul>
        )}

        <div className="flex justify-end gap-2">
          <Button
            variant="outline"
            onClick={() => setOpen(false)}
            disabled={isPending}
          >
            Cancel
          </Button>
          <Button
            disabled={isPending || members.length === 0}
            onClick={async () => {
              const ok = await run(
                () =>
                  apiClient.studio.projects[":id"].events[
                    ":eventId"
                  ].crew.$patch({
                    param: { id: projectId, eventId: event.id },
                    json: { memberIds: [...selected] },
                  }),
                { success: "Crew updated" },
              );
              if (ok) setOpen(false);
            }}
          >
            {isPending ? "Saving…" : "Save crew"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
