"use client";

import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiClient } from "@/lib/api-client";
import { dataStatusLabels, toOptions } from "@/lib/studio";
import type { DataStatus } from "@/zod/schema/studio";
import { FormSheet } from "./form-sheet";
import { FormField, readText, SelectField } from "./studio-form";

export function DataRecordSheet({
  projectId,
  eventId,
  eventName,
  memberId,
  memberName,
  record,
}: {
  projectId: string;
  eventId: string;
  eventName: string;
  memberId: string;
  memberName: string;
  record: {
    status: DataStatus;
    primaryLocation: string | null;
    backupLocation: string | null;
    notes: string | null;
  };
}) {
  return (
    <FormSheet
      trigger={
        <Button variant="ghost" size="icon-sm" aria-label="Update data record">
          <Pencil />
        </Button>
      }
      title={`${memberName} · ${eventName}`}
      description="Where this person's cards were copied, and whether there's a second copy."
      submitLabel="Save"
      success="Data record saved"
      submit={(data) => {
        const json = {
          projectId,
          eventId,
          memberId,
          status: readText(data, "status") as DataStatus,
          primaryLocation: readText(data, "primaryLocation"),
          backupLocation: readText(data, "backupLocation"),
          notes: readText(data, "notes"),
        };
        return () => apiClient.studio.data.$put({ json });
      }}
    >
      <SelectField
        name="status"
        label="Status"
        options={toOptions(dataStatusLabels)}
        defaultValue={record.status === "pending" ? "copied" : record.status}
      />
      <FormField
        label="Primary copy"
        hint="Drive name, NAS folder or cloud path"
      >
        {(id) => (
          <Input
            id={id}
            name="primaryLocation"
            maxLength={200}
            defaultValue={record.primaryLocation ?? ""}
            placeholder="SSD-04 / 2026 / Sharma wedding"
          />
        )}
      </FormField>
      <FormField label="Backup copy">
        {(id) => (
          <Input
            id={id}
            name="backupLocation"
            maxLength={200}
            defaultValue={record.backupLocation ?? ""}
            placeholder="Google Drive / NAS-02"
          />
        )}
      </FormField>
      <FormField label="Notes">
        {(id) => (
          <Input
            id={id}
            name="notes"
            maxLength={500}
            defaultValue={record.notes ?? ""}
            placeholder="2 cards, 412 GB, card B formatted"
          />
        )}
      </FormField>
    </FormSheet>
  );
}
