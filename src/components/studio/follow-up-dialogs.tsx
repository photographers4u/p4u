"use client";

import { CheckCircle2, Trash2, XCircle } from "lucide-react";
import type * as React from "react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { apiClient } from "@/lib/api-client";
import {
  addDays,
  dateToKey,
  followUpModeLabels,
  formatDay,
  todayKey,
} from "@/lib/studio";
import { cn } from "@/lib/utils";
import type { StudioFollowUp } from "@/server/db/schema";
import { type FollowUpMode, followUpModeValues } from "@/zod/schema/studio";
import { ConfirmAction } from "./confirm-action";
import { FormSheet } from "./form-sheet";
import { FormField, readText } from "./studio-form";

const QUICK_DAYS = [
  { label: "Tomorrow", days: 1 },
  { label: "In 3 days", days: 3 },
  { label: "Next week", days: 7 },
  { label: "In 2 weeks", days: 14 },
] as const;

/** Chips for picking the follow-up channel; submits as `name`. */
function ModePicker({
  name,
  value,
  onChange,
}: {
  name: string;
  value: FollowUpMode;
  onChange: (mode: FollowUpMode) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      <input type="hidden" name={name} value={value} />
      {followUpModeValues.map((mode) => (
        <button
          key={mode}
          type="button"
          onClick={() => onChange(mode)}
          className={cn(
            "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
            value === mode
              ? "border-primary bg-primary/5 text-primary"
              : "border-slate-200 text-slate-600 hover:border-slate-300",
          )}
        >
          {followUpModeLabels[mode]}
        </button>
      ))}
    </div>
  );
}

/** Date input with one-tap shortcuts (tomorrow, next week...). */
function QuickDateField({
  name,
  label,
  value,
  onChange,
  required,
}: {
  name: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
}) {
  const today = todayKey();
  return (
    <FormField label={label} required={required}>
      {(id) => (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-1.5">
            {QUICK_DAYS.map((option) => {
              const key = addDays(today, option.days);
              return (
                <button
                  key={option.days}
                  type="button"
                  onClick={() => onChange(key)}
                  className={cn(
                    "rounded-full border px-3 py-1 text-xs transition-colors",
                    value === key
                      ? "border-primary bg-primary/5 font-medium text-primary"
                      : "border-slate-200 text-slate-600 hover:border-slate-300",
                  )}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
          <Input
            id={id}
            name={name}
            type="date"
            min={today}
            required={required}
            value={value}
            onChange={(event) => onChange(event.target.value)}
          />
        </div>
      )}
    </FormField>
  );
}

export type FollowUpClient = {
  id: string;
  name: string;
  contact: string;
  /** e.g. "Wedding · 12 Feb · Quote sent" */
  detail: string;
};

/**
 * Schedules a follow-up for one enquiry, or, given `clients` instead of an
 * enquiry, lets the photographer pick the lead first.
 */
export function ScheduleFollowUpDialog({
  enquiryId,
  clientName,
  clients,
  trigger,
  defaultMode = "call",
}: {
  trigger: React.ReactNode;
  defaultMode?: FollowUpMode;
} & (
  | { enquiryId: string; clientName: string; clients?: undefined }
  | { enquiryId?: undefined; clientName?: undefined; clients: FollowUpClient[] }
)) {
  const [date, setDate] = useState(() => addDays(todayKey(), 1));
  const [mode, setMode] = useState<FollowUpMode>(defaultMode);
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const picked = clients?.find((client) => client.id === pickedId) ?? null;
  const targetId = enquiryId ?? picked?.id ?? null;
  const query = search.trim().toLowerCase();
  const matches = (clients ?? []).filter(
    (client) =>
      !query ||
      client.name.toLowerCase().includes(query) ||
      client.contact.replace(/\s/g, "").includes(query.replace(/\s/g, "")),
  );

  return (
    <FormSheet
      variant="dialog"
      trigger={trigger}
      title="Schedule a follow-up"
      description={
        clientName
          ? `When should you get back to ${clientName}?`
          : "Pick the client, then when to get back to them."
      }
      submitLabel="Schedule"
      success={
        picked
          ? `Follow-up with ${picked.name} scheduled`
          : "Follow-up scheduled"
      }
      submit={(data) => {
        if (!targetId) {
          toast.error("Pick a client first.");
          return null;
        }
        const json = {
          date: readText(data, "date"),
          time: readText(data, "time"),
          mode: readText(data, "mode") as FollowUpMode,
          note: readText(data, "note"),
        };
        return () =>
          apiClient.studio.enquiries[":id"]["follow-ups"].$post({
            param: { id: targetId },
            json,
          });
      }}
    >
      {clients && (
        <FormField label="Client" required>
          {(id) => (
            <div className="space-y-2">
              <Input
                id={id}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search name or phone…"
                autoComplete="off"
              />
              <ul
                aria-label="Open leads"
                className="max-h-52 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200"
              >
                {matches.length === 0 ? (
                  <li className="px-3 py-4 text-center text-sm text-muted-foreground">
                    {clients.length
                      ? "No open lead matches."
                      : "No open leads. Add an enquiry first."}
                  </li>
                ) : (
                  matches.map((client) => (
                    <li key={client.id}>
                      <button
                        type="button"
                        role="option"
                        aria-selected={pickedId === client.id}
                        onClick={() => setPickedId(client.id)}
                        className={cn(
                          "flex w-full items-center justify-between gap-3 px-3 py-2 text-left transition-colors",
                          pickedId === client.id
                            ? "bg-primary/5"
                            : "hover:bg-slate-50",
                        )}
                      >
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-medium text-slate-900">
                            {client.name}
                          </span>
                          <span className="block truncate text-xs text-muted-foreground">
                            {client.contact}
                            {client.detail && ` · ${client.detail}`}
                          </span>
                        </span>
                        {pickedId === client.id && (
                          <CheckCircle2 className="size-4 shrink-0 text-primary" />
                        )}
                      </button>
                    </li>
                  ))
                )}
              </ul>
            </div>
          )}
        </FormField>
      )}
      <QuickDateField
        name="date"
        label="Follow up on"
        value={date}
        onChange={setDate}
        required
      />
      <div className="grid gap-4 sm:grid-cols-[1fr_140px]">
        <FormField label="How">
          {() => <ModePicker name="mode" value={mode} onChange={setMode} />}
        </FormField>
        <FormField label="Time (optional)">
          {(id) => <Input id={id} name="time" type="time" />}
        </FormField>
      </div>
      <FormField label="What to talk about">
        {(id) => (
          <Textarea
            id={id}
            name="note"
            rows={2}
            maxLength={500}
            placeholder="Ask if they reviewed the quote, offer a call with parents…"
          />
        )}
      </FormField>
    </FormSheet>
  );
}

/**
 * Logs how a follow-up went (taken / not taken) and, in the same step,
 * schedules the next one or closes the lead as lost.
 */
export function FollowUpResultDialog({
  enquiryId,
  clientName,
  followUp,
  trigger,
  initialResult = "done",
}: {
  enquiryId: string;
  clientName: string;
  followUp: Pick<StudioFollowUp, "id" | "dueAt" | "mode" | "note">;
  trigger: React.ReactNode;
  initialResult?: "done" | "missed";
}) {
  const [result, setResult] = useState<"done" | "missed">(initialResult);
  const [then, setThen] = useState<"next" | "none" | "lost">("next");
  const [nextDate, setNextDate] = useState(() => addDays(todayKey(), 3));
  const [mode, setMode] = useState<FollowUpMode>(followUp.mode);

  return (
    <FormSheet
      variant="dialog"
      trigger={trigger}
      title={`Follow-up with ${clientName}`}
      description={`${followUpModeLabels[followUp.mode]} planned for ${formatDay(dateToKey(followUp.dueAt), "weekday")}${followUp.note ? ` · ${followUp.note}` : ""}`}
      submitLabel="Save"
      success={
        then === "lost"
          ? "Lead marked as lost"
          : then === "next"
            ? "Saved. Next follow-up scheduled."
            : "Follow-up saved"
      }
      submit={(data) => {
        const json = {
          status: result,
          outcome: readText(data, "outcome"),
          next:
            then === "next"
              ? {
                  date: readText(data, "nextDate"),
                  time: readText(data, "nextTime"),
                  mode: readText(data, "nextMode") as FollowUpMode,
                  note: readText(data, "nextNote"),
                }
              : null,
          closeAs: then === "lost" ? ("lost" as const) : null,
        };
        return () =>
          apiClient.studio.enquiries[":id"]["follow-ups"][":followUpId"].$patch(
            {
              param: { id: enquiryId, followUpId: followUp.id },
              json,
            },
          );
      }}
    >
      <div className="grid grid-cols-2 gap-2">
        <ResultOption
          active={result === "done"}
          onClick={() => setResult("done")}
          icon={CheckCircle2}
          title="Taken"
          description="I spoke to / messaged them"
          tone="emerald"
        />
        <ResultOption
          active={result === "missed"}
          onClick={() => setResult("missed")}
          icon={XCircle}
          title="Not taken"
          description="Didn't happen or no answer"
          tone="slate"
        />
      </div>

      <FormField label={result === "done" ? "What did they say?" : "Why not?"}>
        {(id) => (
          <Textarea
            id={id}
            name="outcome"
            rows={2}
            maxLength={1000}
            placeholder={
              result === "done"
                ? "Liked the quote, discussing with family. Wants 10% off…"
                : "Call not picked up, busy this week…"
            }
          />
        )}
      </FormField>

      <FormField label="What next?">
        {() => (
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ["next", "Schedule next follow-up"],
                ["none", "Nothing for now"],
                ["lost", "Mark lead as lost"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => setThen(value)}
                className={cn(
                  "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                  then === value
                    ? value === "lost"
                      ? "border-red-300 bg-red-50 text-red-700"
                      : "border-primary bg-primary/5 text-primary"
                    : "border-slate-200 text-slate-600 hover:border-slate-300",
                )}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </FormField>

      {then === "next" && (
        <div className="space-y-4 rounded-lg border border-slate-200 bg-slate-50/60 p-4">
          <QuickDateField
            name="nextDate"
            label="Next follow-up"
            value={nextDate}
            onChange={setNextDate}
            required
          />
          <div className="grid gap-4 sm:grid-cols-[1fr_140px]">
            <FormField label="How">
              {() => (
                <ModePicker name="nextMode" value={mode} onChange={setMode} />
              )}
            </FormField>
            <FormField label="Time (optional)">
              {(id) => <Input id={id} name="nextTime" type="time" />}
            </FormField>
          </div>
          <FormField label="Note">
            {(id) => (
              <Input
                id={id}
                name="nextNote"
                maxLength={500}
                placeholder="Share revised quote, confirm dates…"
              />
            )}
          </FormField>
        </div>
      )}
    </FormSheet>
  );
}

function ResultOption({
  active,
  onClick,
  icon: Icon,
  title,
  description,
  tone,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description: string;
  tone: "emerald" | "slate";
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "flex items-start gap-2.5 rounded-lg border p-3 text-left transition-colors",
        active
          ? tone === "emerald"
            ? "border-emerald-400 bg-emerald-50 ring-1 ring-emerald-400"
            : "border-slate-400 bg-slate-50 ring-1 ring-slate-400"
          : "border-slate-200 hover:border-slate-300",
      )}
    >
      <Icon
        className={cn(
          "mt-0.5 size-4 shrink-0",
          tone === "emerald" ? "text-emerald-600" : "text-slate-500",
        )}
      />
      <span>
        <span className="block text-sm font-medium text-slate-900">
          {title}
        </span>
        <span className="block text-xs text-muted-foreground">
          {description}
        </span>
      </span>
    </button>
  );
}

export function DeleteFollowUpButton({
  enquiryId,
  followUpId,
}: {
  enquiryId: string;
  followUpId: string;
}) {
  return (
    <ConfirmAction
      trigger={
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label="Delete follow-up"
          className="text-muted-foreground hover:text-destructive"
        >
          <Trash2 />
        </Button>
      }
      title="Delete this follow-up?"
      description="It's removed from the lead's history and your follow-up list."
      success="Follow-up deleted"
      request={() =>
        apiClient.studio.enquiries[":id"]["follow-ups"][":followUpId"].$delete({
          param: { id: enquiryId, followUpId },
        })
      }
    />
  );
}
