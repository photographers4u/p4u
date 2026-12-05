"use client";

import type { Route } from "next";
import { useRouter } from "next/navigation";
import type * as React from "react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { apiClient } from "@/lib/api-client";
import {
  contractStatusLabels,
  projectStatusLabels,
  shootTypeLabels,
} from "@/lib/studio";
import type { StudioProjectRecord } from "@/server/db/dal/studio";
import type { ProjectStatus, ShootType } from "@/zod/schema/studio";
import { FormSheet } from "./form-sheet";
import {
  FormField,
  readNumber,
  readText,
  SelectField,
  toOptions,
} from "./studio-form";

export function ProjectSheet({
  project,
  trigger,
}: {
  project?: StudioProjectRecord;
  trigger: React.ReactNode;
}) {
  const router = useRouter();

  return (
    <FormSheet<{ id?: string }>
      variant="dialog"
      trigger={trigger}
      title={project ? "Edit project" : "New project"}
      description={
        project
          ? "Update the client and package details."
          : "Just the basics. Events, deliverables and payments come next on the project page."
      }
      submitLabel={project ? "Save changes" : "Create project"}
      success={project ? "Project updated" : "Project created"}
      onSuccess={(payload) => {
        if (!project && payload?.id) {
          router.push(`/studio/projects/${payload.id}` as Route);
        }
      }}
      submit={(data) => {
        const json = {
          name: readText(data, "name"),
          type: readText(data, "type") as ShootType,
          clientName: readText(data, "clientName"),
          clientPhone: readText(data, "clientPhone"),
          clientEmail: readText(data, "clientEmail"),
          status: readText(data, "status") as ProjectStatus,
          totalValue: readNumber(data, "totalValue"),
          notes: readText(data, "notes"),
        };

        return project
          ? () =>
              apiClient.studio.projects[":id"].$patch({
                param: { id: project.id },
                json,
              })
          : () => apiClient.studio.projects.$post({ json });
      }}
    >
      <FormField label="Project name" required>
        {(id) => (
          <Input
            id={id}
            name="name"
            required
            maxLength={160}
            defaultValue={project?.name}
            placeholder="Priya & Rohan wedding"
          />
        )}
      </FormField>
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          name="type"
          label="Shoot type"
          options={toOptions(shootTypeLabels)}
          defaultValue={project?.type ?? "wedding"}
        />
        <FormField label="Package value (₹)">
          {(id) => (
            <Input
              id={id}
              name="totalValue"
              inputMode="numeric"
              defaultValue={project?.totalValue ?? ""}
              placeholder="2,50,000"
            />
          )}
        </FormField>
        <FormField label="Client name" required>
          {(id) => (
            <Input
              id={id}
              name="clientName"
              required
              maxLength={120}
              defaultValue={project?.clientName}
              placeholder="Priya Sharma"
            />
          )}
        </FormField>
        <FormField label="Client phone">
          {(id) => (
            <Input
              id={id}
              name="clientPhone"
              type="tel"
              maxLength={30}
              defaultValue={project?.clientPhone ?? ""}
              placeholder="+91 98200 12345"
            />
          )}
        </FormField>
        <FormField label="Client email" className="sm:col-span-2">
          {(id) => (
            <Input
              id={id}
              name="clientEmail"
              type="email"
              defaultValue={project?.clientEmail ?? ""}
              placeholder="priya@email.com"
            />
          )}
        </FormField>
        {project ? (
          <>
            <SelectField
              name="status"
              label="Status"
              options={toOptions(projectStatusLabels)}
              defaultValue={project.status}
            />
            {/* Contract status follows the client portal (sent → viewed →
                signed); it can't be set by hand. */}
            <FormField label="Contract">
              {(id) => (
                <p
                  id={id}
                  className="flex h-9 items-center text-sm text-muted-foreground"
                >
                  {contractStatusLabels[project.contractStatus]}
                </p>
              )}
            </FormField>
          </>
        ) : (
          <>
            {/* New projects start active. */}
            <input type="hidden" name="status" value="active" />
          </>
        )}
      </div>
      <FormField label="Notes">
        {(id) => (
          <Textarea
            id={id}
            name="notes"
            rows={4}
            maxLength={2000}
            defaultValue={project?.notes ?? ""}
            placeholder="Deliverables, special requests, family contacts…"
          />
        )}
      </FormField>
    </FormSheet>
  );
}
