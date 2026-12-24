"use client";

import { CheckCircle2 } from "lucide-react";
import posthog from "posthog-js";
import { useId, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { VoiceTextarea } from "@/components/voice-textarea";
import { apiClient } from "@/lib/api-client";
import { readApiResponse } from "@/lib/api-response";
import { landingFieldLabels, shootTypeLabels, toOptions } from "@/lib/studio";
import { cn } from "@/lib/utils";
import type { LandingField, ShootType } from "@/zod/schema/studio";
import { NONE, readNumber, readText } from "./studio-form";

export type EnquiryTarget =
  | {
      kind: "landing";
      slug: string;
      src: string | null;
      campaign: string | null;
    }
  | { kind: "profile"; photographerId: string };

const fieldClass = "h-11 bg-white";

/** Enquiry form for clients, used on landing pages and p4u profiles. */
export function PublicEnquiryForm({
  target,
  fields,
  buttonLabel,
  thankYou,
  className,
  defaultEventDate,
}: {
  target: EnquiryTarget;
  fields: readonly LandingField[];
  buttonLabel: string;
  thankYou: string | null;
  className?: string;
  /** Prefilled from "Check your date" on the profile. */
  defaultEventDate?: string;
}) {
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);
  const dateId = useId();
  const show = (field: LandingField) => fields.includes(field);

  if (sent) {
    return (
      <div className="flex flex-col items-center gap-3 px-4 py-10 text-center">
        <CheckCircle2 className="size-10 text-emerald-500" />
        <p className="text-lg font-semibold">Enquiry sent</p>
        <p className="max-w-sm text-sm text-muted-foreground">
          {thankYou ||
            "Thank you! We've got your details and will reach out shortly."}
        </p>
      </div>
    );
  }

  return (
    <form
      className={cn("space-y-3", className)}
      onSubmit={async (event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const shootType = readText(data, "shootType");
        const json = {
          name: readText(data, "name"),
          phone: readText(data, "phone"),
          email: readText(data, "email"),
          shootType:
            shootType && shootType !== NONE ? (shootType as ShootType) : null,
          eventDate: readText(data, "eventDate"),
          venue: readText(data, "venue"),
          guests: readNumber(data, "guests"),
          budget: readNumber(data, "budget"),
          message: readText(data, "message"),
          hpField: readText(data, "hp_field"),
          src: target.kind === "landing" ? target.src : null,
          campaign: target.kind === "landing" ? target.campaign : null,
        };

        setPending(true);
        try {
          const response =
            target.kind === "landing"
              ? await apiClient["studio-public"].book[":slug"].enquiries.$post({
                  param: { slug: target.slug },
                  json,
                })
              : await apiClient["studio-public"].profile[
                  ":photographerId"
                ].enquiries.$post({
                  param: { photographerId: target.photographerId },
                  json,
                });
          const { errorMessage } = await readApiResponse(response);

          if (!response.ok) {
            toast.error(errorMessage ?? "Couldn't send your enquiry.");
            return;
          }
          posthog.capture("enquiry_submitted", {
            target_kind: target.kind,
            shoot_type: json.shootType,
            has_event_date: Boolean(json.eventDate),
            has_budget: json.budget != null,
          });
          setSent(true);
        } catch {
          toast.error("Network error. Please try again.");
        } finally {
          setPending(false);
        }
      }}
    >
      {/* Honeypot: hidden from people, irresistible to bots. */}
      <input
        type="text"
        name="hp_field"
        tabIndex={-1}
        autoComplete="new-password"
        data-1p-ignore
        data-lpignore="true"
        data-bwignore
        aria-hidden
        className="absolute -left-[9999px] h-0 w-0 opacity-0"
      />
      <Input
        name="name"
        required
        maxLength={120}
        placeholder="Your name"
        aria-label="Your name"
        className={fieldClass}
      />
      <Input
        name="phone"
        type="tel"
        required
        maxLength={30}
        placeholder="Phone / WhatsApp"
        aria-label="Phone"
        className={fieldClass}
      />
      {show("email") && (
        <Input
          name="email"
          type="email"
          placeholder={landingFieldLabels.email}
          aria-label={landingFieldLabels.email}
          className={fieldClass}
        />
      )}
      {show("shootType") && (
        <Select name="shootType" defaultValue={NONE}>
          <SelectTrigger
            className={cn(fieldClass, "w-full")}
            aria-label="Shoot type"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NONE}>What are you planning?</SelectItem>
            {toOptions(shootTypeLabels).map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
      {show("eventDate") && (
        <div>
          <label
            htmlFor={dateId}
            className="mb-1 block text-xs text-muted-foreground"
          >
            {landingFieldLabels.eventDate}
          </label>
          <Input
            id={dateId}
            name="eventDate"
            type="date"
            defaultValue={defaultEventDate}
            className={fieldClass}
          />
        </div>
      )}
      {show("venue") && (
        <Input
          name="venue"
          maxLength={200}
          placeholder={landingFieldLabels.venue}
          aria-label={landingFieldLabels.venue}
          className={fieldClass}
        />
      )}
      {(show("guests") || show("budget")) && (
        <div className="grid grid-cols-2 gap-3">
          {show("guests") && (
            <Input
              name="guests"
              inputMode="numeric"
              placeholder="Guests"
              aria-label={landingFieldLabels.guests}
              className={fieldClass}
            />
          )}
          {show("budget") && (
            <Input
              name="budget"
              inputMode="numeric"
              placeholder="Budget (₹)"
              aria-label={landingFieldLabels.budget}
              className={fieldClass}
            />
          )}
        </div>
      )}
      {show("message") && (
        <VoiceTextarea
          name="message"
          rows={3}
          maxLength={1500}
          placeholder="Tell us about your event"
          aria-label={landingFieldLabels.message}
          className="bg-white"
        />
      )}
      <Button
        type="submit"
        className="h-11 w-full text-base"
        disabled={pending}
      >
        {pending ? "Sending…" : buttonLabel}
      </Button>
      <p className="text-center text-[11px] text-muted-foreground">
        Your details go only to this photographer.
      </p>
    </form>
  );
}
