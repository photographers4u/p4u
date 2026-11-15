"use client";

import {
  AlertCircle,
  Check,
  ChevronRight,
  Clock,
  Copy,
  Loader2,
  MapPin,
  MessageSquare,
  Pencil,
  Phone,
  Plus,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type * as React from "react";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { apiClient } from "@/lib/api-client";
import { readApiResponse } from "@/lib/api-response";
import {
  crewSlotLabels,
  dateToKey,
  eventServiceLabels,
  formatDay,
  memberRoleLabels,
} from "@/lib/studio";
import { cn } from "@/lib/utils";
import type { StudioMemberRecord } from "@/server/db/dal/studio";
import type { StudioProjectEvent } from "@/server/db/schema";
import {
  type CrewSlot,
  crewSlotValues,
  type EventService,
  eventServiceValues,
  type ProjectEventInput,
} from "@/zod/schema/studio";
import { ConfirmAction } from "./confirm-action";
import { CrewPicker } from "./crew-picker";
import { Pill, StudioCard } from "./studio-ui";

// ---------------------------------------------------------------------------
// Draft model
// ---------------------------------------------------------------------------

type Meridiem = "" | "AM" | "PM";
type TimeParts = { h: string; m: string; p: Meridiem };

type Draft = {
  date: string;
  start: TimeParts;
  end: TimeParts;
  name: string;
  venue: string;
  guestCount: string;
  contactNumber: string;
  mapsUrl: string;
  crewSizes: Record<CrewSlot, string>;
  services: EventService[];
  notes: string;
};

const HOURS = Array.from({ length: 12 }, (_, i) => String(i + 1));
const MINUTES = Array.from({ length: 12 }, (_, i) =>
  String(i * 5).padStart(2, "0"),
);

const EMPTY_TIME: TimeParts = { h: "", m: "", p: "" };

function emptyCrewSizes(): Record<CrewSlot, string> {
  return Object.fromEntries(crewSlotValues.map((slot) => [slot, ""])) as Record<
    CrewSlot,
    string
  >;
}

function emptyDraft(): Draft {
  return {
    date: "",
    start: EMPTY_TIME,
    end: EMPTY_TIME,
    name: "",
    venue: "",
    guestCount: "",
    contactNumber: "",
    mapsUrl: "",
    crewSizes: emptyCrewSizes(),
    services: [],
    notes: "",
  };
}

/** "18:30" -> { h: "6", m: "30", p: "PM" } */
function toParts(time: string | null): TimeParts {
  if (!time) return EMPTY_TIME;
  const [hh, mm] = time.split(":").map(Number);
  return {
    h: String(hh % 12 === 0 ? 12 : hh % 12),
    m: String(mm).padStart(2, "0"),
    p: hh >= 12 ? "PM" : "AM",
  };
}

/** Complete parts -> "HH:MM", otherwise null. */
function fromParts({ h, m, p }: TimeParts): string | null {
  if (!h || !m || !p) return null;
  const hour = (Number(h) % 12) + (p === "PM" ? 12 : 0);
  return `${String(hour).padStart(2, "0")}:${m}`;
}

function formatTime(parts: TimeParts) {
  return fromParts(parts) ? `${parts.h}:${parts.m} ${parts.p}` : null;
}

function toDraft(event: StudioProjectEvent): Draft {
  const crewSizes = emptyCrewSizes();
  for (const slot of crewSlotValues) {
    const count = event.crewSizes?.[slot];
    if (count) crewSizes[slot] = String(count);
  }
  return {
    date: dateToKey(event.date),
    start: toParts(event.startTime),
    end: toParts(event.endTime),
    name: event.name,
    venue: event.venue ?? "",
    guestCount: event.guestCount != null ? String(event.guestCount) : "",
    contactNumber: event.contactNumber ?? "",
    mapsUrl: event.mapsUrl ?? "",
    crewSizes,
    services: event.services ?? [],
    notes: event.notes ?? "",
  };
}

/** Draft -> API body, or null while the required date and name are missing. */
function toInput(draft: Draft): ProjectEventInput | null {
  if (!draft.date || !draft.name.trim()) return null;

  const crewSizes: Partial<Record<CrewSlot, number>> = {};
  for (const slot of crewSlotValues) {
    const count = Number(draft.crewSizes[slot]);
    if (count > 0) crewSizes[slot] = Math.min(50, Math.floor(count));
  }
  const guests = draft.guestCount.trim();

  return {
    date: draft.date,
    name: draft.name.trim(),
    startTime: fromParts(draft.start),
    endTime: fromParts(draft.end),
    venue: draft.venue.trim() || null,
    guestCount: guests ? Math.max(0, Math.floor(Number(guests))) || 0 : null,
    contactNumber: draft.contactNumber.trim() || null,
    mapsUrl: draft.mapsUrl.trim(),
    crewSizes,
    services: draft.services,
    notes: draft.notes.trim() || null,
  };
}

// ---------------------------------------------------------------------------
// Editor
// ---------------------------------------------------------------------------

type Row = {
  key: string;
  id: string | null;
  editing: boolean;
  initial?: Draft;
};

/** Saves pending edits: the event id, null if never saved, false on error. */
type Flush = () => Promise<string | null | false>;

export function ScheduleEditor({
  projectId,
  events,
  members,
  busy,
  nextHref,
}: {
  projectId: string;
  events: StudioProjectEvent[];
  members: StudioMemberRecord[];
  /** eventId -> memberId -> other events that member works that day. */
  busy: Record<string, Record<string, string[]>>;
  nextHref: string;
}) {
  const router = useRouter();
  const [rows, setRows] = useState<Row[]>(() =>
    events.map((event) => ({ key: event.id, id: event.id, editing: false })),
  );
  const [finishing, setFinishing] = useState(false);
  const flushers = useRef(new Map<string, Flush>());

  // Pick up server changes (refresh after Done, crew updates, deletes).
  useEffect(() => {
    setRows((current) => {
      const known = new Set(current.map((row) => row.id));
      const serverIds = new Set(events.map((event) => event.id));
      const kept = current.filter((row) => !row.id || serverIds.has(row.id));
      const added = events
        .filter((event) => !known.has(event.id))
        .map((event) => ({ key: event.id, id: event.id, editing: false }));
      return [...kept, ...added];
    });
  }, [events]);

  const eventById = new Map(events.map((event) => [event.id, event]));
  const order = new Map(events.map((event, index) => [event.id, index]));
  const sorted = [...rows].sort(
    (a, b) =>
      (a.id ? (order.get(a.id) ?? 1e6) : 1e6) -
      (b.id ? (order.get(b.id) ?? 1e6) : 1e6),
  );
  const anyEditing = rows.some((row) => row.editing);

  const patchRow = (key: string, patch: Partial<Row>) =>
    setRows((current) =>
      current.map((row) => (row.key === key ? { ...row, ...patch } : row)),
    );

  const register = useCallback((key: string, flush: Flush | null) => {
    if (flush) flushers.current.set(key, flush);
    else flushers.current.delete(key);
  }, []);

  function addEvent() {
    const key = `draft-${crypto.randomUUID()}`;
    setRows((current) => [...current, { key, id: null, editing: true }]);
  }

  async function finish() {
    setFinishing(true);
    try {
      const editingKeys = rows.filter((r) => r.editing).map((r) => r.key);
      const results = await Promise.all(
        editingKeys.map(
          (key) => flushers.current.get(key)?.() ?? Promise.resolve(null),
        ),
      );
      if (results.some((result) => result === false)) {
        toast.error("Fix the highlighted event before finishing.");
        return;
      }
      const dropKeys = new Set(
        editingKeys.filter((_, index) => results[index] === null),
      );
      setRows((current) =>
        current
          .filter((row) => !dropKeys.has(row.key))
          .map((row) => ({ ...row, editing: false })),
      );
      if (dropKeys.size) {
        toast.message("Events without a date and name weren't saved.");
      }
      router.refresh();
    } finally {
      setFinishing(false);
    }
  }

  async function duplicate(draft: Draft) {
    const input = toInput(draft);
    if (!input) return;
    const response = await apiClient.studio.projects[":id"].events.$post({
      param: { id: projectId },
      json: { ...input, name: `${input.name} (copy)`.slice(0, 120) },
    });
    const { errorMessage, payload } = await readApiResponse<{ id?: string }>(
      response,
    );
    if (!response.ok || !payload?.id) {
      toast.error(errorMessage ?? "Couldn't duplicate the event.");
      return;
    }
    const id = payload.id;
    setRows((current) => [
      ...current,
      {
        key: id,
        id,
        editing: true,
        initial: { ...draft, name: `${draft.name.trim()} (copy)` },
      },
    ]);
    toast.success("Event duplicated");
    router.refresh();
  }

  return (
    <StudioCard className="p-5 sm:p-6">
      <div className="flex items-center justify-between gap-4">
        <h2 className="font-semibold text-slate-950">
          Event schedule <span className="text-destructive">*</span>
        </h2>
        {anyEditing && (
          <Button
            variant="outline"
            size="sm"
            onClick={finish}
            disabled={finishing}
          >
            {finishing ? <Loader2 className="animate-spin" /> : <Check />}
            Done
          </Button>
        )}
      </div>

      <div className="mt-5 space-y-4">
        {sorted.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">
            No events yet. Click Add event below.
          </p>
        ) : (
          sorted.map((row) => (
            <EventCard
              key={row.key}
              projectId={projectId}
              row={row}
              event={row.id ? (eventById.get(row.id) ?? null) : null}
              members={members}
              busy={row.id ? (busy[row.id] ?? {}) : {}}
              register={register}
              onEdit={() => patchRow(row.key, { editing: true })}
              onCreated={(id) => patchRow(row.key, { id })}
              onRemoved={() =>
                setRows((current) => current.filter((r) => r.key !== row.key))
              }
              onDuplicate={duplicate}
            />
          ))
        )}
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-2">
        <Button onClick={addEvent}>
          <Plus />
          Add event
        </Button>
        {anyEditing && (
          <Button variant="outline" onClick={finish} disabled={finishing}>
            <Check />
            Done
          </Button>
        )}
      </div>

      <div className="mt-6 flex justify-end">
        <Button asChild>
          <Link href={nextHref as Route}>
            Next
            <ChevronRight />
          </Link>
        </Button>
      </div>
    </StudioCard>
  );
}

// ---------------------------------------------------------------------------
// One event
// ---------------------------------------------------------------------------

type SaveState =
  | { kind: "idle" }
  | { kind: "incomplete" }
  | { kind: "saving" }
  | { kind: "saved" }
  | { kind: "error"; message: string };

function EventCard({
  projectId,
  row,
  event,
  members,
  busy,
  register,
  onEdit,
  onCreated,
  onRemoved,
  onDuplicate,
}: {
  projectId: string;
  row: Row;
  event: StudioProjectEvent | null;
  members: StudioMemberRecord[];
  busy: Record<string, string[]>;
  register: (key: string, flush: Flush | null) => void;
  onEdit: () => void;
  onCreated: (id: string) => void;
  onRemoved: () => void;
  onDuplicate: (draft: Draft) => Promise<void>;
}) {
  const [draft, setDraft] = useState<Draft>(
    () => row.initial ?? (event ? toDraft(event) : emptyDraft()),
  );
  const [state, setState] = useState<SaveState>({ kind: "idle" });
  const [showNotes, setShowNotes] = useState(Boolean(draft.notes));
  const [duplicating, setDuplicating] = useState(false);

  const draftRef = useRef(draft);
  draftRef.current = draft;
  const idRef = useRef(row.id);
  const chain = useRef<Promise<boolean>>(Promise.resolve(true));
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const touched = useRef(false);
  const onCreatedRef = useRef(onCreated);
  onCreatedRef.current = onCreated;

  // While collapsed, mirror the server copy (crew changes, other tabs).
  const eventJson = event ? JSON.stringify(event) : null;
  // biome-ignore lint/correctness/useExhaustiveDependencies: keyed on eventJson
  useEffect(() => {
    if (!row.editing && event) setDraft(toDraft(event));
  }, [eventJson, row.editing]);

  const save = useCallback((): Promise<boolean> => {
    chain.current = chain.current.then(async () => {
      const input = toInput(draftRef.current);
      if (!input) {
        setState({ kind: "incomplete" });
        // Nothing saved yet is fine for a fresh draft; Done drops it.
        return true;
      }
      setState({ kind: "saving" });
      try {
        const id = idRef.current;
        const response = id
          ? await apiClient.studio.projects[":id"].events[":eventId"].$patch({
              param: { id: projectId, eventId: id },
              json: input,
            })
          : await apiClient.studio.projects[":id"].events.$post({
              param: { id: projectId },
              json: input,
            });
        const { errorMessage, payload } = await readApiResponse<{
          id?: string;
        }>(response);
        if (!response.ok) {
          setState({
            kind: "error",
            message: errorMessage ?? "Couldn't save this event.",
          });
          return false;
        }
        if (!id && payload?.id) {
          idRef.current = payload.id;
          onCreatedRef.current(payload.id);
        }
        setState({ kind: "saved" });
        return true;
      } catch {
        setState({
          kind: "error",
          message: "Network error. Check your connection.",
        });
        return false;
      }
    });
    return chain.current;
  }, [projectId]);

  // Debounced autosave while editing; `draft` is the trigger.
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-run on each edit
  useEffect(() => {
    if (!row.editing || !touched.current) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void save(), 700);
    return () => clearTimeout(timer.current);
  }, [draft, row.editing, save]);

  useEffect(() => {
    if (!row.editing) return;
    register(row.key, async () => {
      clearTimeout(timer.current);
      const ok = await (touched.current ? save() : chain.current);
      return ok ? idRef.current : false;
    });
    return () => register(row.key, null);
  }, [register, row.editing, row.key, save]);

  function update(patch: Partial<Draft>) {
    touched.current = true;
    setDraft((current) => ({ ...current, ...patch }));
  }

  const deleteButton = (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      aria-label="Delete event"
      className="text-red-500 hover:bg-red-50 hover:text-red-600"
    >
      <Trash2 />
    </Button>
  );

  const deleteControl = idRef.current ? (
    <ConfirmAction
      trigger={deleteButton}
      title={`Delete ${draft.name || "this event"}?`}
      description="The event and its crew assignments will be removed."
      success="Event deleted"
      request={() =>
        apiClient.studio.projects[":id"].events[":eventId"].$delete({
          param: { id: projectId, eventId: idRef.current ?? "" },
        })
      }
      onDone={onRemoved}
    />
  ) : (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      aria-label="Discard event"
      className="text-red-500 hover:bg-red-50 hover:text-red-600"
      onClick={onRemoved}
    >
      <Trash2 />
    </Button>
  );

  if (!row.editing) {
    return (
      <EventSummary
        projectId={projectId}
        draft={draft}
        event={event}
        members={members}
        busy={busy}
        onEdit={onEdit}
        actions={deleteControl}
      />
    );
  }

  const remainingServices = eventServiceValues.filter(
    (service) => !draft.services.includes(service),
  );

  return (
    <div
      className={cn(
        "rounded-xl border bg-white p-4 sm:p-5",
        state.kind === "error" ? "border-red-300" : "border-slate-200",
      )}
    >
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1.15fr)_minmax(0,1.15fr)]">
        <Field label="Event name" required>
          {(id) => (
            <Input
              id={id}
              value={draft.name}
              onChange={(e) => update({ name: e.target.value })}
              placeholder="e.g. Sangeet"
              maxLength={120}
              className="h-10"
            />
          )}
        </Field>
        <Field label="Date" required>
          {(id) => (
            <Input
              id={id}
              type="date"
              value={draft.date}
              onChange={(e) => update({ date: e.target.value })}
              className="h-10"
            />
          )}
        </Field>
        <TimeField
          label="Start time"
          value={draft.start}
          onChange={(start) => update({ start })}
        />
        <TimeField
          label="End time"
          value={draft.end}
          onChange={(end) => update({ end })}
        />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <Field label="Location name" optional>
          {(id) => (
            <Input
              id={id}
              value={draft.venue}
              onChange={(e) => update({ venue: e.target.value })}
              placeholder="e.g. Taj Lands End"
              maxLength={200}
              className="h-10"
            />
          )}
        </Field>
        <Field label="Final guest count" optional>
          {(id) => (
            <Input
              id={id}
              inputMode="numeric"
              value={draft.guestCount}
              onChange={(e) =>
                update({ guestCount: e.target.value.replace(/\D/g, "") })
              }
              placeholder="0"
              maxLength={6}
              className="h-10"
            />
          )}
        </Field>
        <Field label="Contact number" optional>
          {(id) => (
            <Input
              id={id}
              type="tel"
              inputMode="tel"
              value={draft.contactNumber}
              onChange={(e) => update({ contactNumber: e.target.value })}
              placeholder="For on-ground coordination"
              maxLength={30}
              className="h-10"
            />
          )}
        </Field>
      </div>

      <div className="mt-4">
        <Field label="Google Maps URL" optional>
          {(id) => (
            <Input
              id={id}
              type="url"
              inputMode="url"
              value={draft.mapsUrl}
              onChange={(e) => update({ mapsUrl: e.target.value })}
              placeholder="https://maps.google.com/…"
              maxLength={500}
              className="h-10"
            />
          )}
        </Field>
      </div>

      <div className="mt-5">
        <FieldLabel>Crew sizes</FieldLabel>
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-3">
          {crewSlotValues.map((slot) => (
            <CrewSizeInput
              key={slot}
              label={crewSlotLabels[slot]}
              value={draft.crewSizes[slot]}
              onChange={(value) =>
                update({ crewSizes: { ...draft.crewSizes, [slot]: value } })
              }
            />
          ))}
        </div>
      </div>

      <div className="mt-5">
        <div className="flex flex-wrap items-center gap-3">
          <FieldLabel>Other services</FieldLabel>
          {remainingServices.length > 0 && (
            <select
              aria-label="Add a service"
              value=""
              onChange={(e) => {
                const value = e.target.value as EventService;
                if (value) update({ services: [...draft.services, value] });
              }}
              className="h-8 rounded-md border border-input bg-white px-2 text-xs text-slate-700"
            >
              <option value="">+ Add service…</option>
              {remainingServices.map((service) => (
                <option key={service} value={service}>
                  {eventServiceLabels[service]}
                </option>
              ))}
            </select>
          )}
        </div>
        {draft.services.length === 0 ? (
          <p className="mt-2 text-xs text-muted-foreground">
            No other services added
          </p>
        ) : (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {draft.services.map((service) => (
              <span
                key={service}
                className="inline-flex items-center gap-1 rounded-full bg-primary/10 py-1 pr-1 pl-2.5 text-xs font-medium text-primary"
              >
                {eventServiceLabels[service]}
                <button
                  type="button"
                  aria-label={`Remove ${eventServiceLabels[service]}`}
                  onClick={() =>
                    update({
                      services: draft.services.filter((s) => s !== service),
                    })
                  }
                  className="flex size-4 items-center justify-center rounded-full hover:bg-primary/15"
                >
                  <X className="size-3" />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>

      {showNotes && (
        <div className="mt-5">
          <Field label="Notes" optional>
            {(id) => (
              <Textarea
                id={id}
                value={draft.notes}
                onChange={(e) => update({ notes: e.target.value })}
                placeholder="Rituals to cover, family contacts, dress code…"
                rows={3}
                maxLength={2000}
              />
            )}
          </Field>
        </div>
      )}

      <div className="mt-4 flex items-center justify-between gap-3">
        <SaveStatus state={state} />
        <div className="flex items-center gap-0.5">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={showNotes ? "Hide notes" : "Add notes"}
            aria-pressed={showNotes}
            onClick={() => setShowNotes((value) => !value)}
            className={cn(showNotes && "bg-slate-100")}
          >
            <MessageSquare />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="Duplicate event"
            disabled={!toInput(draft) || duplicating}
            onClick={async () => {
              setDuplicating(true);
              try {
                await onDuplicate(draft);
              } finally {
                setDuplicating(false);
              }
            }}
          >
            {duplicating ? <Loader2 className="animate-spin" /> : <Copy />}
          </Button>
          {deleteControl}
        </div>
      </div>
    </div>
  );
}

function EventSummary({
  projectId,
  draft,
  event,
  members,
  busy,
  onEdit,
  actions,
}: {
  projectId: string;
  draft: Draft;
  event: StudioProjectEvent | null;
  members: StudioMemberRecord[];
  busy: Record<string, string[]>;
  onEdit: () => void;
  actions: React.ReactNode;
}) {
  const memberById = new Map(members.map((member) => [member.id, member]));
  const start = formatTime(draft.start);
  const end = formatTime(draft.end);
  const time = start && end ? `${start} – ${end}` : (start ?? end);
  const slots = crewSlotValues.filter((slot) => Number(draft.crewSizes[slot]));
  const needed = slots.reduce(
    (sum, slot) => sum + Number(draft.crewSizes[slot]),
    0,
  );
  const assigned = event?.crew.length ?? 0;
  const day = draft.date ? new Date(`${draft.date}T00:00:00`) : null;

  return (
    <div className="flex gap-4 rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex w-14 shrink-0 flex-col items-center self-start rounded-xl border border-primary/20 bg-primary/5 py-2 text-center text-primary">
        <span className="text-[10px] font-semibold uppercase">
          {day?.toLocaleString("en-IN", { month: "short" })}
        </span>
        <span className="text-xl font-semibold leading-none">
          {day?.getDate()}
        </span>
      </div>

      <div className="min-w-0 flex-1 space-y-2">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="font-medium text-slate-950">{draft.name}</p>
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
              {draft.date && <span>{formatDay(draft.date, "long")}</span>}
              {time && (
                <span className="flex items-center gap-1">
                  <Clock className="size-3" />
                  {time}
                </span>
              )}
              {draft.venue &&
                (draft.mapsUrl ? (
                  <a
                    href={draft.mapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1 hover:text-primary hover:underline"
                  >
                    <MapPin className="size-3" />
                    {draft.venue}
                  </a>
                ) : (
                  <span className="flex items-center gap-1">
                    <MapPin className="size-3" />
                    {draft.venue}
                  </span>
                ))}
              {draft.guestCount && (
                <span className="flex items-center gap-1">
                  <Users className="size-3" />
                  {Number(draft.guestCount).toLocaleString("en-IN")} guests
                </span>
              )}
              {draft.contactNumber && (
                <a
                  href={`tel:${draft.contactNumber}`}
                  className="flex items-center gap-1 hover:text-primary"
                >
                  <Phone className="size-3" />
                  {draft.contactNumber}
                </a>
              )}
            </p>
          </div>
          <div className="flex items-center gap-1">
            {event && (
              <CrewPicker
                projectId={projectId}
                event={event}
                members={members}
                busy={busy}
                trigger={
                  <Button variant="outline" size="sm">
                    <UserPlus />
                    Crew
                  </Button>
                }
              />
            )}
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Edit ${draft.name}`}
              onClick={onEdit}
            >
              <Pencil />
            </Button>
            {actions}
          </div>
        </div>

        {(slots.length > 0 || draft.services.length > 0) && (
          <div className="flex flex-wrap gap-1.5">
            {slots.map((slot) => (
              <Pill
                key={slot}
                className="bg-slate-100 text-slate-700 ring-slate-500/10"
              >
                {draft.crewSizes[slot]} × {crewSlotLabels[slot]}
              </Pill>
            ))}
            {draft.services.map((service) => (
              <Pill
                key={service}
                className="bg-primary/5 text-primary ring-primary/15"
              >
                {eventServiceLabels[service]}
              </Pill>
            ))}
          </div>
        )}

        {(assigned > 0 || needed > 0) && (
          <div className="flex flex-wrap items-center gap-1.5">
            {event?.crew.map((crew) => (
              <Pill
                key={crew.memberId}
                className="bg-white text-slate-700 ring-slate-200"
              >
                {memberById.get(crew.memberId)?.name ?? "Removed"}
                <span className="text-muted-foreground">
                  · {memberRoleLabels[crew.role]}
                </span>
              </Pill>
            ))}
            {needed > assigned && (
              <Pill className="bg-amber-50 text-amber-700 ring-amber-600/15">
                {needed - assigned} slot{needed - assigned === 1 ? "" : "s"}{" "}
                open
              </Pill>
            )}
          </div>
        )}

        {draft.notes && (
          <p className="whitespace-pre-line text-xs text-muted-foreground">
            {draft.notes}
          </p>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Small pieces
// ---------------------------------------------------------------------------

function FieldLabel({
  children,
  htmlFor,
}: {
  children: React.ReactNode;
  htmlFor?: string;
}) {
  return (
    <label
      htmlFor={htmlFor}
      className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500"
    >
      {children}
    </label>
  );
}

function Field({
  label,
  required,
  optional,
  children,
}: {
  label: string;
  required?: boolean;
  optional?: boolean;
  children: (id: string) => React.ReactNode;
}) {
  const id = useId();
  return (
    <div className="min-w-0">
      <FieldLabel htmlFor={id}>
        {label}
        {required && <span className="text-destructive"> *</span>}
        {optional && (
          <span className="ml-1 font-normal normal-case tracking-normal text-slate-400">
            (optional)
          </span>
        )}
      </FieldLabel>
      <div className="mt-1.5">{children(id)}</div>
    </div>
  );
}

const selectClass =
  "h-10 min-w-0 flex-1 rounded-md border border-input bg-white px-2 text-sm text-slate-900 outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

function TimeField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: TimeParts;
  onChange: (value: TimeParts) => void;
}) {
  const id = useId();
  const minutes =
    value.m && !MINUTES.includes(value.m) ? [...MINUTES, value.m] : MINUTES;

  return (
    <div className="min-w-0">
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <div className="mt-1.5 flex gap-1.5">
        <select
          id={id}
          aria-label={`${label} hour`}
          value={value.h}
          onChange={(e) =>
            onChange({
              h: e.target.value,
              m: value.m || "00",
              p: value.p || "PM",
            })
          }
          className={selectClass}
        >
          <option value="">HH</option>
          {HOURS.map((h) => (
            <option key={h} value={h}>
              {h}
            </option>
          ))}
        </select>
        <select
          aria-label={`${label} minutes`}
          value={value.m}
          onChange={(e) => onChange({ ...value, m: e.target.value })}
          className={selectClass}
        >
          <option value="">MM</option>
          {minutes.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
        <select
          aria-label={`${label} AM or PM`}
          value={value.p}
          onChange={(e) =>
            onChange({ ...value, p: e.target.value as Meridiem })
          }
          className={selectClass}
        >
          <option value="">--</option>
          <option value="AM">AM</option>
          <option value="PM">PM</option>
        </select>
      </div>
    </div>
  );
}

function CrewSizeInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-[11px] font-medium text-slate-600">
        {label}
      </label>
      <Input
        id={id}
        inputMode="numeric"
        value={value}
        onChange={(e) =>
          onChange(e.target.value.replace(/\D/g, "").slice(0, 2))
        }
        placeholder="0"
        className="h-9 w-16 text-center"
      />
    </div>
  );
}

function SaveStatus({ state }: { state: SaveState }) {
  switch (state.kind) {
    case "saving":
      return (
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Loader2 className="size-3.5 animate-spin" />
          Saving…
        </span>
      );
    case "saved":
      return (
        <span className="flex items-center gap-1.5 text-xs text-emerald-600">
          <Check className="size-3.5" />
          Saved
        </span>
      );
    case "incomplete":
      return (
        <span className="text-xs text-amber-600">
          Add a date and event name to save.
        </span>
      );
    case "error":
      return (
        <span className="flex items-center gap-1.5 text-xs text-red-600">
          <AlertCircle className="size-3.5" />
          {state.message}
        </span>
      );
    default:
      return (
        <span className="text-xs text-muted-foreground">
          Changes save automatically.
        </span>
      );
  }
}
