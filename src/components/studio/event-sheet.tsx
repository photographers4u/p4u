"use client";

import type * as React from "react";
import { Input } from "@/components/ui/input";
import { apiClient } from "@/lib/api-client";
import { dateToKey } from "@/lib/studio";
import type { StudioProjectEvent } from "@/server/db/schema";
import { FormSheet } from "./form-sheet";
import { FormField, readNumber, readText } from "./studio-form";

const EVENT_SUGGESTIONS = [
  "Haldi",
  "Mehendi",
  "Sangeet",
  "Wedding",
  "Reception",
  "Engagement",
  "Pre-wedding shoot",
  "Shoot",
];

export function EventSheet({
  projectId,
  event,
  trigger,
}: {
  projectId: string;
  event?: StudioProjectEvent;
  trigger: React.ReactNode;
}) {
  return (
    <FormSheet
      trigger={trigger}
      title={event ? `Edit ${event.name}` : "Add event"}
      description="One shoot day or function within this project."
      submitLabel={event ? "Save changes" : "Add event"}
      success={event ? "Event updated" : "Event added"}
      submit={(data) => {
        const json = {
          name: readText(data, "name"),
          date: readText(data, "date"),
          startTime: readText(data, "startTime"),
          endTime: readText(data, "endTime"),
          venue: readText(data, "venue"),
          crewNeeded: readNumber(data, "crewNeeded") ?? 0,
        };

        return event
          ? () =>
              apiClient.studio.projects[":id"].events[":eventId"].$patch({
                param: { id: projectId, eventId: event.id },
                json,
              })
          : () =>
              apiClient.studio.projects[":id"].events.$post({
                param: { id: projectId },
                json,
              });
      }}
    >
      <FormField label="Event" required>
        {(id) => (
          <>
            <Input
              id={id}
              name="name"
              required
              maxLength={120}
              list={`${id}-suggestions`}
              defaultValue={event?.name}
              placeholder="Wedding"
            />
            <datalist id={`${id}-suggestions`}>
              {EVENT_SUGGESTIONS.map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>
          </>
        )}
      </FormField>
      <FormField label="Date" required>
        {(id) => (
          <Input
            id={id}
            name="date"
            type="date"
            required
            defaultValue={event ? dateToKey(event.date) : ""}
          />
        )}
      </FormField>
      <div className="grid grid-cols-2 gap-4">
        <FormField label="Starts">
          {(id) => (
            <Input
              id={id}
              name="startTime"
              type="time"
              defaultValue={event?.startTime ?? ""}
            />
          )}
        </FormField>
        <FormField label="Ends">
          {(id) => (
            <Input
              id={id}
              name="endTime"
              type="time"
              defaultValue={event?.endTime ?? ""}
            />
          )}
        </FormField>
      </div>
      <FormField label="Venue">
        {(id) => (
          <Input
            id={id}
            name="venue"
            maxLength={200}
            defaultValue={event?.venue ?? ""}
            placeholder="Taj Lands End, Mumbai"
          />
        )}
      </FormField>
      <FormField
        label="Crew needed"
        hint="How many people this event needs. Open slots show up on your dashboard."
      >
        {(id) => (
          <Input
            id={id}
            name="crewNeeded"
            type="number"
            min={0}
            max={50}
            defaultValue={event?.crewNeeded ?? 2}
          />
        )}
      </FormField>
    </FormSheet>
  );
}
