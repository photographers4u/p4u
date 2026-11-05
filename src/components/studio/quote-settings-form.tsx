"use client";

import { Lock, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { apiClient } from "@/lib/api-client";
import type { StudioQuoteSettings } from "@/server/db/schema";
import {
  FormField,
  readNumber,
  readText,
  useStudioAction,
} from "./studio-form";
import { StudioCard } from "./studio-ui";

let rowCounter = 0;

export function QuoteSettingsForm({
  settings,
}: {
  settings: StudioQuoteSettings;
}) {
  const { run, isPending } = useStudioAction();
  const [rates, setRates] = useState(() =>
    settings.rateCard.map((rate) => ({
      key: rate.id,
      name: rate.name,
      unitPrice: rate.unitPrice,
    })),
  );

  return (
    <form
      className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]"
      onSubmit={async (event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        await run(
          () =>
            apiClient.studio.quotations.settings.$patch({
              json: {
                validDays: readNumber(data, "validDays") ?? 15,
                taxPercent: Math.min(28, readNumber(data, "taxPercent") ?? 0),
                paymentPolicy: readText(data, "paymentPolicy"),
                terms: readText(data, "terms"),
                rateCard: rates
                  .filter((rate) => rate.name.trim())
                  .map(({ name, unitPrice }) => ({
                    name: name.trim(),
                    unitPrice,
                  })),
              },
            }),
          { success: "Rates & defaults saved" },
        );
      }}
    >
      <StudioCard className="p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-semibold">Rate card</h2>
            <p className="text-xs text-muted-foreground">
              Your standard services and prices. One click adds them to a
              quotation.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() =>
              setRates((current) => [
                ...current,
                { key: `new-${++rowCounter}`, name: "", unitPrice: 0 },
              ])
            }
          >
            <Plus />
            Add service
          </Button>
        </div>
        <div className="mt-4 space-y-2">
          {rates.length === 0 && (
            <p className="rounded-lg border border-dashed border-slate-200 px-4 py-6 text-center text-sm text-muted-foreground">
              e.g. Candid photographer · per day, Cinematographer, Drone,
              Premium album (40 sheets)…
            </p>
          )}
          {rates.map((rate) => (
            <div
              key={rate.key}
              className="grid grid-cols-[1fr_130px_32px] gap-2"
            >
              <Input
                value={rate.name}
                onChange={(e) =>
                  setRates((current) =>
                    current.map((r) =>
                      r.key === rate.key ? { ...r, name: e.target.value } : r,
                    ),
                  )
                }
                maxLength={120}
                placeholder="Candid photographer – per day"
                aria-label="Service"
              />
              <Input
                value={rate.unitPrice || ""}
                onChange={(e) => {
                  const value = Number(e.target.value.replace(/[,\s₹]/g, ""));
                  setRates((current) =>
                    current.map((r) =>
                      r.key === rate.key
                        ? {
                            ...r,
                            unitPrice: Number.isFinite(value)
                              ? Math.max(0, Math.round(value))
                              : 0,
                          }
                        : r,
                    ),
                  );
                }}
                inputMode="numeric"
                placeholder="₹ price"
                aria-label="Price"
              />
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Remove service"
                onClick={() =>
                  setRates((current) =>
                    current.filter((r) => r.key !== rate.key),
                  )
                }
              >
                <Trash2 />
              </Button>
            </div>
          ))}
        </div>
      </StudioCard>

      <div className="space-y-6">
        <StudioCard className="space-y-4 p-5">
          <h2 className="font-semibold">Defaults for new quotations</h2>
          <div className="grid grid-cols-2 gap-4">
            <FormField label="Valid for (days)">
              {(id) => (
                <Input
                  id={id}
                  name="validDays"
                  type="number"
                  min={1}
                  max={365}
                  defaultValue={settings.validDays}
                />
              )}
            </FormField>
            <FormField label="GST (%)">
              {(id) => (
                <Input
                  id={id}
                  name="taxPercent"
                  type="number"
                  min={0}
                  max={28}
                  defaultValue={settings.taxPercent}
                />
              )}
            </FormField>
          </div>
          <FormField label="Payment policy">
            {(id) => (
              <Textarea
                id={id}
                name="paymentPolicy"
                rows={3}
                maxLength={2000}
                defaultValue={settings.paymentPolicy ?? ""}
              />
            )}
          </FormField>
          <FormField label="Terms & conditions">
            {(id) => (
              <Textarea
                id={id}
                name="terms"
                rows={5}
                maxLength={4000}
                defaultValue={settings.terms ?? ""}
                placeholder="Delivery timelines, travel outside city, raw files policy…"
              />
            )}
          </FormField>
          <p className="flex items-start gap-2 text-xs text-muted-foreground">
            <Lock className="mt-0.5 size-3.5 shrink-0" />
            Clients see only the final line items, totals, payment policy and
            terms. Never your internal notes.
          </p>
          <Button type="submit" className="w-full" disabled={isPending}>
            {isPending ? "Saving…" : "Save rates & defaults"}
          </Button>
        </StudioCard>
      </div>
    </form>
  );
}
