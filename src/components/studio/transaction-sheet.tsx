"use client";

import { Plus } from "lucide-react";
import type * as React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiClient } from "@/lib/api-client";
import {
  expenseCategoryLabels,
  paymentModeLabels,
  todayKey,
  toOptions,
} from "@/lib/studio";
import {
  type ExpenseCategory,
  type PaymentMode,
  paymentModeValues,
  type TransactionKind,
} from "@/zod/schema/studio";
import { FormSheet } from "./form-sheet";
import {
  FormField,
  readNumber,
  readOptionalSelect,
  readText,
  SelectField,
} from "./studio-form";

type Option = { id: string; name: string };

const copy: Record<
  TransactionKind,
  { title: string; description: string; submit: string; success: string }
> = {
  payment: {
    title: "Record client payment",
    description: "Advance, instalment or final payment received.",
    submit: "Record payment",
    success: "Payment recorded",
  },
  expense: {
    title: "Add expense",
    description: "Travel, gear, rent… tie it to a project or keep it general.",
    submit: "Add expense",
    success: "Expense added",
  },
  payout: {
    title: "Pay crew",
    description: "What you paid a team member or freelancer.",
    submit: "Record payout",
    success: "Payout recorded",
  },
};

export function TransactionSheet({
  kind,
  projects,
  members,
  defaultProjectId,
  modes,
  trigger,
}: {
  kind: TransactionKind;
  projects: Option[];
  members: Option[];
  defaultProjectId?: string;
  /** Enabled payment modes (Settings -> Payment & invoice); all if absent. */
  modes?: PaymentMode[];
  trigger: React.ReactNode;
}) {
  const modeOptions = (modes?.length ? modes : paymentModeValues).map(
    (value) => ({ value, label: paymentModeLabels[value] }),
  );
  const text = copy[kind];

  return (
    <FormSheet
      trigger={trigger}
      title={text.title}
      description={text.description}
      submitLabel={text.submit}
      success={text.success}
      submit={(data) => {
        const amount = readNumber(data, "amount");
        const json = {
          kind,
          projectId: readOptionalSelect(data, "projectId"),
          memberId: readOptionalSelect(data, "memberId"),
          category: readOptionalSelect(
            data,
            "category",
          ) as ExpenseCategory | null,
          mode: readText(data, "mode") as PaymentMode,
          amount: amount ?? 0,
          date: readText(data, "date"),
          description: readText(data, "description"),
        };
        return () => apiClient.studio.finance.$post({ json });
      }}
    >
      <FormField label="Amount (₹)" required>
        {(id) => (
          <Input
            id={id}
            name="amount"
            required
            inputMode="numeric"
            placeholder="25,000"
            autoFocus
          />
        )}
      </FormField>

      {kind === "payout" && (
        <SelectField
          name="memberId"
          label="Paid to"
          required
          options={members.map((m) => ({ value: m.id, label: m.name }))}
        />
      )}

      {kind === "expense" && (
        <SelectField
          name="category"
          label="Category"
          options={toOptions(expenseCategoryLabels)}
          defaultValue="travel"
        />
      )}

      <SelectField
        name="projectId"
        label="Project"
        options={projects.map((p) => ({ value: p.id, label: p.name }))}
        defaultValue={defaultProjectId}
        noneLabel={kind === "expense" ? "General studio expense" : "No project"}
      />

      <div className="grid grid-cols-2 gap-4">
        <SelectField
          name="mode"
          label="Paid via"
          options={modeOptions}
          defaultValue={modeOptions[0]?.value}
        />
        <FormField label="Date" required>
          {(id) => (
            <Input
              id={id}
              name="date"
              type="date"
              required
              defaultValue={todayKey()}
            />
          )}
        </FormField>
      </div>

      <FormField label="Note">
        {(id) => (
          <Input
            id={id}
            name="description"
            maxLength={300}
            placeholder={
              kind === "payment"
                ? "Advance for wedding"
                : kind === "payout"
                  ? "Second shooter, reception"
                  : "Cab to venue"
            }
          />
        )}
      </FormField>
    </FormSheet>
  );
}

export function TransactionActions({
  projects,
  members,
  defaultProjectId,
  modes,
  size = "default",
}: {
  projects: Option[];
  members: Option[];
  defaultProjectId?: string;
  modes?: PaymentMode[];
  size?: "default" | "sm";
}) {
  return (
    <>
      <TransactionSheet
        kind="expense"
        projects={projects}
        members={members}
        defaultProjectId={defaultProjectId}
        modes={modes}
        trigger={
          <Button variant="outline" size={size}>
            Add expense
          </Button>
        }
      />
      <TransactionSheet
        kind="payout"
        projects={projects}
        members={members}
        defaultProjectId={defaultProjectId}
        modes={modes}
        trigger={
          <Button variant="outline" size={size}>
            Pay crew
          </Button>
        }
      />
      <TransactionSheet
        kind="payment"
        projects={projects}
        members={members}
        defaultProjectId={defaultProjectId}
        modes={modes}
        trigger={
          <Button size={size}>
            <Plus />
            Record payment
          </Button>
        }
      />
    </>
  );
}
