"use client";

import type { Route } from "next";
import { useRouter } from "next/navigation";
import type * as React from "react";
import { Input } from "@/components/ui/input";
import { apiClient } from "@/lib/api-client";
import { dateToKey, formatInr, paymentModeLabels } from "@/lib/studio";
import type { StudioEnquiryRecord } from "@/server/db/dal/studio";
import type { PaymentMode } from "@/zod/schema/studio";
import { FormSheet } from "./form-sheet";
import {
  FormField,
  readNumber,
  readText,
  SelectField,
  toOptions,
} from "./studio-form";

/**
 * "Booked!" in one step: confirm the package value and date, note the
 * advance, and land on a project that's already filled in.
 */
export function BookEnquiryDialog({
  enquiry,
  quoteTotal,
  trigger,
}: {
  enquiry: Pick<StudioEnquiryRecord, "id" | "name" | "eventDate" | "budget">;
  /** Total of the latest quotation, used as the package value. */
  quoteTotal: number | null;
  trigger: React.ReactNode;
}) {
  const router = useRouter();
  const value = quoteTotal ?? enquiry.budget;

  return (
    <FormSheet<{ projectId: string }>
      variant="dialog"
      trigger={trigger}
      title={`Book ${enquiry.name}`}
      description={
        quoteTotal !== null
          ? `Creates the project from their quotation (${formatInr(quoteTotal)}). You can change anything later.`
          : "Creates the project with the enquiry details. You can change anything later."
      }
      submitLabel="Mark as booked"
      success="Booked! Project created."
      onSuccess={({ projectId }) =>
        router.push(`/studio/projects/${projectId}` as Route)
      }
      submit={(data) => {
        const json = {
          totalValue: readNumber(data, "totalValue"),
          eventDate: readText(data, "eventDate"),
          advance: readNumber(data, "advance"),
          advanceMode: readText(data, "advanceMode") as PaymentMode,
        };
        return () =>
          apiClient.studio.enquiries[":id"].book.$post({
            param: { id: enquiry.id },
            json,
          });
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Package value (₹)">
          {(id) => (
            <Input
              id={id}
              name="totalValue"
              inputMode="numeric"
              defaultValue={value ?? ""}
              placeholder="2,50,000"
            />
          )}
        </FormField>
        <FormField label="Event date">
          {(id) => (
            <Input
              id={id}
              name="eventDate"
              type="date"
              defaultValue={
                enquiry.eventDate ? dateToKey(enquiry.eventDate) : ""
              }
            />
          )}
        </FormField>
        <FormField label="Advance received (₹)" hint="Leave blank if none yet">
          {(id) => (
            <Input
              id={id}
              name="advance"
              inputMode="numeric"
              placeholder="50,000"
            />
          )}
        </FormField>
        <SelectField
          name="advanceMode"
          label="Paid by"
          options={toOptions(paymentModeLabels)}
          defaultValue="upi"
        />
      </div>
    </FormSheet>
  );
}
