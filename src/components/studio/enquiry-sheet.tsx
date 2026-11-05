"use client";

import type * as React from "react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { apiClient } from "@/lib/api-client";
import {
  dateToKey,
  enquirySourceLabels,
  enquiryStatusLabels,
  shootTypeLabels,
  todayKey,
} from "@/lib/studio";
import type {
  StudioEnquiryRecord,
  StudioMemberRecord,
} from "@/server/db/dal/studio";
import type {
  EnquirySource,
  EnquiryStatus,
  ShootType,
} from "@/zod/schema/studio";
import { FormSheet } from "./form-sheet";
import {
  FormField,
  readNumber,
  readOptionalSelect,
  readText,
  SelectField,
  toOptions,
} from "./studio-form";

export function EnquirySheet({
  enquiry,
  members,
  trigger,
}: {
  enquiry?: StudioEnquiryRecord;
  members: Pick<StudioMemberRecord, "id" | "name">[];
  trigger: React.ReactNode;
}) {
  return (
    <FormSheet
      variant="dialog"
      trigger={trigger}
      title={enquiry ? "Edit enquiry" : "Add enquiry"}
      description="A lead from a call, DM, referral or your P4U profile."
      submitLabel={enquiry ? "Save changes" : "Add enquiry"}
      success={enquiry ? "Enquiry updated" : "Enquiry added"}
      submit={(data) => {
        const json = {
          name: readText(data, "name"),
          contact: readText(data, "contact"),
          email: readText(data, "email"),
          receivedOn: readText(data, "receivedOn"),
          shootType: readOptionalSelect(data, "shootType") as ShootType | null,
          eventDate: readText(data, "eventDate"),
          venue: readText(data, "venue"),
          budget: readNumber(data, "budget"),
          guests: readNumber(data, "guests"),
          source: readText(data, "source") as EnquirySource,
          status: readText(data, "status") as EnquiryStatus,
          assignedTo: readOptionalSelect(data, "assignedTo"),
          notes: readText(data, "notes"),
        };

        return enquiry
          ? () =>
              apiClient.studio.enquiries[":id"].$patch({
                param: { id: enquiry.id },
                json,
              })
          : () => apiClient.studio.enquiries.$post({ json });
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Client name" required>
          {(id) => (
            <Input
              id={id}
              name="name"
              required
              maxLength={120}
              defaultValue={enquiry?.name}
              placeholder="Priya & Rohan"
            />
          )}
        </FormField>
        <FormField label="Phone / contact" required>
          {(id) => (
            <Input
              id={id}
              name="contact"
              required
              maxLength={120}
              defaultValue={enquiry?.contact}
              placeholder="+91 98200 12345"
            />
          )}
        </FormField>
        <FormField label="Email">
          {(id) => (
            <Input
              id={id}
              name="email"
              type="email"
              defaultValue={enquiry?.email ?? ""}
              placeholder="priya@email.com"
            />
          )}
        </FormField>
        <FormField label="Received on" required>
          {(id) => (
            <Input
              id={id}
              name="receivedOn"
              type="date"
              required
              defaultValue={
                enquiry ? dateToKey(enquiry.receivedAt) : todayKey()
              }
            />
          )}
        </FormField>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          name="shootType"
          label="Shoot type"
          options={toOptions(shootTypeLabels)}
          defaultValue={enquiry?.shootType}
          noneLabel="Not sure yet"
        />
        <FormField label="Event date">
          {(id) => (
            <Input
              id={id}
              name="eventDate"
              type="date"
              defaultValue={
                enquiry?.eventDate ? dateToKey(enquiry.eventDate) : ""
              }
            />
          )}
        </FormField>
        <FormField label="Venue / city">
          {(id) => (
            <Input
              id={id}
              name="venue"
              maxLength={200}
              defaultValue={enquiry?.venue ?? ""}
              placeholder="JW Marriott, Pune"
            />
          )}
        </FormField>
        <FormField label="Budget (₹)">
          {(id) => (
            <Input
              id={id}
              name="budget"
              inputMode="numeric"
              defaultValue={enquiry?.budget ?? ""}
              placeholder="2,00,000"
            />
          )}
        </FormField>
        <FormField label="Guests">
          {(id) => (
            <Input
              id={id}
              name="guests"
              inputMode="numeric"
              defaultValue={enquiry?.guests ?? ""}
              placeholder="300"
            />
          )}
        </FormField>
        <SelectField
          name="source"
          label="Source"
          options={toOptions(enquirySourceLabels)}
          defaultValue={enquiry?.source ?? "instagram"}
        />
        <SelectField
          name="status"
          label="Status"
          options={toOptions(enquiryStatusLabels)}
          defaultValue={enquiry?.status ?? "new"}
        />
        <SelectField
          name="assignedTo"
          label="Assigned to"
          options={members.map((member) => ({
            value: member.id,
            label: member.name,
          }))}
          defaultValue={enquiry?.assignedTo}
          noneLabel="Unassigned"
        />
      </div>

      <FormField label="Notes">
        {(id) => (
          <Textarea
            id={id}
            name="notes"
            rows={4}
            maxLength={2000}
            defaultValue={enquiry?.notes ?? ""}
            placeholder="Events, coverage they asked for, how they found you…"
          />
        )}
      </FormField>
    </FormSheet>
  );
}
