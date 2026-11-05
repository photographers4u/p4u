"use client";

import { Plus, Trash2 } from "lucide-react";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { apiClient } from "@/lib/api-client";
import {
  addDays,
  dateToKey,
  formatInr,
  quotationTotals,
  shootTypeLabels,
  todayKey,
  toOptions,
} from "@/lib/studio";
import type { StudioQuotationRecord } from "@/server/db/dal/studio-ops";
import type { StudioQuoteSettings } from "@/server/db/schema";
import type { ShootType } from "@/zod/schema/studio";
import {
  FormField,
  readText,
  SelectField,
  useStudioAction,
} from "./studio-form";
import { StudioCard } from "./studio-ui";

type Line = {
  key: string;
  description: string;
  quantity: number;
  unitPrice: number;
};

export type QuotationPrefill = {
  enquiryId: string;
  clientName: string;
  clientPhone: string | null;
  clientEmail: string | null;
  shootType: ShootType | null;
  eventDate: string | null;
  venue: string | null;
};

let lineCounter = 0;
const nextKey = () => `line-${++lineCounter}`;

function toNumber(value: string) {
  const parsed = Number(value.replace(/[,\s₹]/g, ""));
  return Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed) : 0;
}

export function QuotationBuilder({
  quotation,
  settings,
  prefill,
}: {
  quotation?: StudioQuotationRecord;
  settings: StudioQuoteSettings;
  prefill?: QuotationPrefill;
}) {
  const router = useRouter();
  const { run, isPending } = useStudioAction();
  const listId = useId();
  const [lines, setLines] = useState<Line[]>(() =>
    quotation
      ? quotation.items.map((item) => ({ ...item, key: item.id }))
      : [{ key: nextKey(), description: "", quantity: 1, unitPrice: 0 }],
  );
  const [discount, setDiscount] = useState(quotation?.discount ?? 0);
  const [taxPercent, setTaxPercent] = useState(
    quotation?.taxPercent ?? settings.taxPercent,
  );
  const totals = quotationTotals({ items: lines, discount, taxPercent });

  function updateLine(key: string, patch: Partial<Line>) {
    setLines((current) =>
      current.map((line) => (line.key === key ? { ...line, ...patch } : line)),
    );
  }

  function addLine(description = "", unitPrice = 0) {
    setLines((current) => {
      // Fill the empty starter row instead of stacking a new one under it.
      const blank = current.find(
        (line) => !line.description && line.unitPrice === 0,
      );
      if (blank && description) {
        return current.map((line) =>
          line.key === blank.key ? { ...line, description, unitPrice } : line,
        );
      }
      return [
        ...current,
        { key: nextKey(), description, quantity: 1, unitPrice },
      ];
    });
  }

  return (
    <form
      className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]"
      onSubmit={async (event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const json = {
          title: readText(data, "title"),
          clientName: readText(data, "clientName"),
          clientPhone: readText(data, "clientPhone"),
          clientEmail: readText(data, "clientEmail"),
          shootType: readText(data, "shootType") as ShootType,
          eventDate: readText(data, "eventDate"),
          venue: readText(data, "venue"),
          enquiryId: quotation?.enquiryId ?? prefill?.enquiryId ?? null,
          items: lines
            .filter((line) => line.description.trim())
            .map(({ description, quantity, unitPrice }) => ({
              description: description.trim(),
              quantity,
              unitPrice,
            })),
          discount,
          taxPercent,
          validUntil: readText(data, "validUntil"),
          paymentPolicy: readText(data, "paymentPolicy"),
          terms: readText(data, "terms"),
        };

        if (quotation) {
          await run(
            () =>
              apiClient.studio.quotations[":id"].$patch({
                param: { id: quotation.id },
                json,
              }),
            { success: "Quotation saved" },
          );
        } else {
          await run<{ id: string }>(
            () => apiClient.studio.quotations.$post({ json }),
            {
              success: "Quotation created",
              onSuccess: ({ id }) =>
                router.replace(`/studio/quotations/${id}` as Route),
            },
          );
        }
      }}
    >
      <div className="space-y-6">
        <StudioCard className="space-y-4 p-5">
          <h2 className="font-semibold">Client & shoot</h2>
          <FormField label="Quotation title" required>
            {(id) => (
              <Input
                id={id}
                name="title"
                required
                maxLength={160}
                defaultValue={
                  quotation?.title ??
                  (prefill ? `${prefill.clientName} – photography` : "")
                }
                placeholder="Priya & Rohan wedding coverage"
              />
            )}
          </FormField>
          <div className="grid gap-4 sm:grid-cols-3">
            <FormField label="Client name" required>
              {(id) => (
                <Input
                  id={id}
                  name="clientName"
                  required
                  maxLength={120}
                  defaultValue={quotation?.clientName ?? prefill?.clientName}
                />
              )}
            </FormField>
            <FormField label="Phone">
              {(id) => (
                <Input
                  id={id}
                  name="clientPhone"
                  type="tel"
                  maxLength={30}
                  defaultValue={
                    quotation?.clientPhone ?? prefill?.clientPhone ?? ""
                  }
                />
              )}
            </FormField>
            <FormField label="Email">
              {(id) => (
                <Input
                  id={id}
                  name="clientEmail"
                  type="email"
                  defaultValue={
                    quotation?.clientEmail ?? prefill?.clientEmail ?? ""
                  }
                />
              )}
            </FormField>
            <SelectField
              name="shootType"
              label="Shoot type"
              options={toOptions(shootTypeLabels)}
              defaultValue={
                quotation?.shootType ?? prefill?.shootType ?? "wedding"
              }
            />
            <FormField label="Event date">
              {(id) => (
                <Input
                  id={id}
                  name="eventDate"
                  type="date"
                  defaultValue={
                    quotation?.eventDate
                      ? dateToKey(quotation.eventDate)
                      : (prefill?.eventDate ?? "")
                  }
                />
              )}
            </FormField>
            <FormField label="Venue">
              {(id) => (
                <Input
                  id={id}
                  name="venue"
                  maxLength={200}
                  defaultValue={quotation?.venue ?? prefill?.venue ?? ""}
                />
              )}
            </FormField>
          </div>
        </StudioCard>

        <StudioCard className="p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-semibold">What's included</h2>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => addLine()}
            >
              <Plus />
              Add line
            </Button>
          </div>

          {settings.rateCard.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              <span className="py-1 text-xs text-muted-foreground">
                Quick add:
              </span>
              {settings.rateCard.map((rate) => (
                <button
                  key={rate.id}
                  type="button"
                  onClick={() => addLine(rate.name, rate.unitPrice)}
                  className="rounded-full border border-slate-200 px-2.5 py-1 text-xs transition-colors hover:border-primary hover:text-primary"
                >
                  {rate.name}
                </button>
              ))}
            </div>
          )}

          <div className="mt-4 space-y-2">
            <div className="hidden grid-cols-[1fr_70px_120px_110px_32px] gap-2 px-1 text-xs font-medium text-muted-foreground sm:grid">
              <span>Item</span>
              <span>Qty</span>
              <span>Rate (₹)</span>
              <span className="text-right">Amount</span>
              <span />
            </div>
            {lines.map((line) => (
              <div
                key={line.key}
                className="grid grid-cols-[1fr_70px_100px_32px] items-center gap-2 sm:grid-cols-[1fr_70px_120px_110px_32px]"
              >
                <Input
                  value={line.description}
                  onChange={(e) =>
                    updateLine(line.key, { description: e.target.value })
                  }
                  list={listId}
                  maxLength={200}
                  placeholder="Candid photography – wedding day"
                  aria-label="Item"
                />
                <Input
                  value={line.quantity}
                  onChange={(e) =>
                    updateLine(line.key, {
                      quantity: Math.max(1, toNumber(e.target.value) || 1),
                    })
                  }
                  inputMode="numeric"
                  aria-label="Quantity"
                />
                <Input
                  value={line.unitPrice || ""}
                  onChange={(e) =>
                    updateLine(line.key, {
                      unitPrice: toNumber(e.target.value),
                    })
                  }
                  inputMode="numeric"
                  placeholder="0"
                  aria-label="Rate"
                />
                <span className="hidden text-right text-sm font-medium tabular-nums sm:block">
                  {formatInr(line.quantity * line.unitPrice)}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Remove line"
                  disabled={lines.length === 1}
                  onClick={() =>
                    setLines((current) =>
                      current.filter((l) => l.key !== line.key),
                    )
                  }
                >
                  <Trash2 />
                </Button>
              </div>
            ))}
            <datalist id={listId}>
              {settings.rateCard.map((rate) => (
                <option key={rate.id} value={rate.name} />
              ))}
            </datalist>
          </div>
        </StudioCard>

        <StudioCard className="space-y-4 p-5">
          <h2 className="font-semibold">Shown to the client</h2>
          <FormField label="Payment policy">
            {(id) => (
              <Textarea
                id={id}
                name="paymentPolicy"
                rows={3}
                maxLength={2000}
                defaultValue={
                  quotation
                    ? (quotation.paymentPolicy ?? "")
                    : (settings.paymentPolicy ?? "")
                }
              />
            )}
          </FormField>
          <FormField label="Terms & conditions">
            {(id) => (
              <Textarea
                id={id}
                name="terms"
                rows={4}
                maxLength={4000}
                defaultValue={
                  quotation ? (quotation.terms ?? "") : (settings.terms ?? "")
                }
              />
            )}
          </FormField>
        </StudioCard>
      </div>

      <div className="lg:sticky lg:top-6 lg:self-start">
        <StudioCard className="space-y-4 p-5">
          <h2 className="font-semibold">Summary</h2>
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Subtotal</dt>
              <dd className="tabular-nums">{formatInr(totals.subtotal)}</dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="text-muted-foreground">Discount (₹)</dt>
              <Input
                value={discount || ""}
                onChange={(e) => setDiscount(toNumber(e.target.value))}
                inputMode="numeric"
                placeholder="0"
                className="h-8 w-28 text-right"
                aria-label="Discount"
              />
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="text-muted-foreground">GST (%)</dt>
              <Input
                value={taxPercent || ""}
                onChange={(e) =>
                  setTaxPercent(Math.min(28, toNumber(e.target.value)))
                }
                inputMode="numeric"
                placeholder="0"
                className="h-8 w-28 text-right"
                aria-label="GST percent"
              />
            </div>
            {totals.tax > 0 && (
              <div className="flex justify-between">
                <dt className="text-muted-foreground">GST</dt>
                <dd className="tabular-nums">{formatInr(totals.tax)}</dd>
              </div>
            )}
            <div className="flex justify-between border-t border-slate-200 pt-3 text-base font-semibold">
              <dt>Total</dt>
              <dd className="tabular-nums">{formatInr(totals.total)}</dd>
            </div>
          </dl>
          <FormField label="Valid until" required>
            {(id) => (
              <Input
                id={id}
                name="validUntil"
                type="date"
                required
                defaultValue={
                  quotation
                    ? dateToKey(quotation.validUntil)
                    : addDays(todayKey(), settings.validDays)
                }
              />
            )}
          </FormField>
          <Button type="submit" className="h-10 w-full" disabled={isPending}>
            {isPending
              ? "Saving…"
              : quotation
                ? "Save changes"
                : "Create quotation"}
          </Button>
        </StudioCard>
      </div>
    </form>
  );
}
