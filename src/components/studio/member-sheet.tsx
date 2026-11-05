"use client";

import type * as React from "react";
import { Input } from "@/components/ui/input";
import { apiClient } from "@/lib/api-client";
import { memberRoleLabels, memberTypeLabels } from "@/lib/studio";
import type { StudioMemberRecord } from "@/server/db/dal/studio";
import type { MemberRole, MemberType } from "@/zod/schema/studio";
import { FormSheet } from "./form-sheet";
import {
  FormField,
  readNumber,
  readText,
  SelectField,
  toOptions,
} from "./studio-form";

export function MemberSheet({
  member,
  trigger,
}: {
  member?: StudioMemberRecord;
  trigger: React.ReactNode;
}) {
  return (
    <FormSheet
      trigger={trigger}
      title={member ? `Edit ${member.name}` : "Add team member"}
      description="In-house crew and freelancers you book for shoots."
      submitLabel={member ? "Save changes" : "Add member"}
      success={member ? "Member updated" : "Member added"}
      submit={(data) => {
        const json = {
          name: readText(data, "name"),
          role: readText(data, "role") as MemberRole,
          type: readText(data, "type") as MemberType,
          phone: readText(data, "phone"),
          email: readText(data, "email"),
          dayRate: readNumber(data, "dayRate"),
        };

        return member
          ? () =>
              apiClient.studio.members[":id"].$patch({
                param: { id: member.id },
                json,
              })
          : () => apiClient.studio.members.$post({ json });
      }}
    >
      <FormField label="Full name" required>
        {(id) => (
          <Input
            id={id}
            name="name"
            required
            maxLength={120}
            defaultValue={member?.name}
            placeholder="Aarav Patel"
          />
        )}
      </FormField>
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          name="role"
          label="Role"
          options={toOptions(memberRoleLabels)}
          defaultValue={member?.role}
        />
        <SelectField
          name="type"
          label="Works as"
          options={toOptions(memberTypeLabels)}
          defaultValue={member?.type ?? "freelancer"}
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Phone">
          {(id) => (
            <Input
              id={id}
              name="phone"
              type="tel"
              maxLength={30}
              defaultValue={member?.phone ?? ""}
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
              defaultValue={member?.email ?? ""}
              placeholder="aarav@email.com"
            />
          )}
        </FormField>
      </div>
      <FormField
        label="Day rate (₹)"
        hint="What you pay them per shoot day. Used for crew costing later."
      >
        {(id) => (
          <Input
            id={id}
            name="dayRate"
            inputMode="numeric"
            defaultValue={member?.dayRate ?? ""}
            placeholder="8,000"
          />
        )}
      </FormField>
    </FormSheet>
  );
}
