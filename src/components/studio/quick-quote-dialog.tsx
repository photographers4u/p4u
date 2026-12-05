"use client";

import { CheckCircle2, Plus, Trash2, X } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import type * as React from "react";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { apiClient } from "@/lib/api-client";
import {
  addDays,
  formatDay,
  formatInr,
  quotationTotals,
  shootTypeLabels,
  todayKey,
} from "@/lib/studio";
import { cn } from "@/lib/utils";
import type { StudioEnquiryRecord } from "@/server/db/dal/studio";
import type {
  StudioQuoteSettings,
  StudioQuoteTemplate,
} from "@/server/db/schema";
import { ShareLink } from "./share-link";
import { useStudioAction } from "./studio-form";

type Line = {
  key: string;
  description: string;
  quantity: number;
  unitPrice: number;
};

let lineCounter = 0;
const nextKey = () => `quick-line-${++lineCounter}`;

function toNumber(value: string) {
  const parsed = Number(value.replace(/[,\s₹]/g, ""));
  return Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed) : 0;
}

const FOLLOW_UP_OPTIONS = [
  { label: "Tomorrow", days: 1 },
  { label: "In 2 days", days: 2 },
  { label: "In 3 days", days: 3 },
  { label: "Next week", days: 7 },
  { label: "Don't schedule", days: null },
] as const;

/**
 * A one-screen quotation laid out like an invoice: pick rate-card items, set
 * a discount, send. Marks the lead "Quote sent", books the first follow-up
 * and hands back a link to share on WhatsApp.
 */
/** The quote this one revises: its lines become the starting point. */
export type PreviousQuote = {
  items: { description: string; quantity: number; unitPrice: number }[];
  discount: number;
  taxPercent: number;
  revision: number;
  total: number;
};

type Source = "previous" | "blank" | `template:${string}`;

function toLines(items: PreviousQuote["items"]): Line[] {
  return items.length
    ? items.map((item) => ({ key: nextKey(), ...item }))
    : [{ key: nextKey(), description: "", quantity: 1, unitPrice: 0 }];
}

export function QuickQuoteDialog({
  enquiry,
  studioName,
  settings,
  templates,
  previous,
  trigger,
}: {
  enquiry: Pick<
    StudioEnquiryRecord,
    "id" | "name" | "contact" | "shootType" | "eventDate" | "venue" | "budget"
  >;
  studioName: string;
  settings: StudioQuoteSettings;
  /** Saved quotes to start from. */
  templates: StudioQuoteTemplate[];
  /** Latest quote already sent on this enquiry: makes this a revision. */
  previous: PreviousQuote | null;
  trigger: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const { run, isPending } = useStudioAction();
  const listId = useId();

  /** Revisions start from the last quote, new quotes from the first template. */
  const defaultSource: Source = previous
    ? "previous"
    : templates[0]
      ? `template:${templates[0].id}`
      : "blank";
  const [source, setSource] = useState<Source>(defaultSource);
  const [lines, setLines] = useState<Line[]>(() => linesFor(defaultSource));
  const [discount, setDiscount] = useState(() => discountFor(defaultSource));
  const [taxPercent, setTaxPercent] = useState(
    previous?.taxPercent ?? settings.taxPercent,
  );
  const [saveTemplate, setSaveTemplate] = useState(false);
  const [templateName, setTemplateName] = useState("");
  const revision = previous ? previous.revision + 1 : 1;

  function linesFor(next: Source): Line[] {
    if (next === "previous" && previous) return toLines(previous.items);
    if (next.startsWith("template:")) {
      const template = templates.find((t) => `template:${t.id}` === next);
      if (template) return toLines(template.items);
    }
    return toLines([]);
  }

  function discountFor(next: Source) {
    if (next === "previous" && previous) return previous.discount;
    const template = templates.find((t) => `template:${t.id}` === next);
    return template?.discount ?? 0;
  }

  function pickSource(next: Source) {
    setSource(next);
    setLines(linesFor(next));
    setDiscount(discountFor(next));
  }
  const [followUpDays, setFollowUpDays] = useState<number | null>(2);
  const [sent, setSent] = useState<{ id: string; token: string } | null>(null);
  const totals = quotationTotals({ items: lines, discount, taxPercent });
  const today = todayKey();

  function updateLine(key: string, patch: Partial<Line>) {
    setLines((current) =>
      current.map((line) => (line.key === key ? { ...line, ...patch } : line)),
    );
  }

  function addLine(description = "", unitPrice = 0) {
    setLines((current) => {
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

  function reset() {
    setSource(defaultSource);
    setLines(linesFor(defaultSource));
    setDiscount(discountFor(defaultSource));
    setTaxPercent(previous?.taxPercent ?? settings.taxPercent);
    setSaveTemplate(false);
    setTemplateName("");
    setFollowUpDays(2);
    setSent(null);
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const items = lines
      .filter((line) => line.description.trim())
      .map(({ description, quantity, unitPrice }) => ({
        description: description.trim(),
        quantity,
        unitPrice,
      }));

    await run<{ id: string; token: string }>(
      () =>
        apiClient.studio.enquiries[":id"]["quick-quote"].$post({
          param: { id: enquiry.id },
          json: {
            items,
            discount,
            taxPercent,
            followUpOn:
              followUpDays === null ? null : addDays(today, followUpDays),
            saveAsTemplate:
              saveTemplate && templateName.trim() ? templateName.trim() : null,
          },
        }),
      {
        success: "Quote ready to send",
        onSuccess: (payload) => setSent(payload),
      },
    );
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) reset();
      }}
    >
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="flex max-h-[92svh] max-w-[calc(100%-2rem)] flex-col gap-0 p-0 sm:max-w-2xl">
        {sent ? (
          <div className="space-y-5 p-6">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 size-6 shrink-0 text-emerald-600" />
              <div>
                <DialogTitle>
                  {revision > 1 ? "Revised quote" : "Quote"} ready for{" "}
                  {enquiry.name}
                </DialogTitle>
                <DialogDescription className="mt-1">
                  Send the link on WhatsApp. They can open, accept or ask for
                  changes.
                  {followUpDays !== null &&
                    ` A follow-up is on your list for ${formatDay(addDays(today, followUpDays), "weekday")}.`}
                </DialogDescription>
              </div>
            </div>
            <ShareLink
              path={`/q/${sent.token}`}
              phone={enquiry.contact}
              message={`Hi ${enquiry.name}, here's your quotation from ${studioName}:`}
            />
            <div className="flex justify-between gap-2 border-t border-slate-200 pt-4">
              <Button asChild variant="ghost" size="sm">
                <Link href={`/studio/quotations/${sent.id}` as Route}>
                  Edit full quotation
                </Link>
              </Button>
              <Button size="sm" onClick={() => setOpen(false)}>
                Done
              </Button>
            </div>
          </div>
        ) : (
          <form className="flex min-h-0 flex-1 flex-col" onSubmit={submit}>
            <div className="flex-1 overflow-y-auto">
              {/* Invoice header */}
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 bg-slate-50/70 px-6 py-5">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-primary">
                    {revision > 1
                      ? `Revised quote · #${revision}`
                      : "Quotation"}
                  </p>
                  <DialogTitle className="mt-1 text-lg">
                    {studioName}
                  </DialogTitle>
                  <DialogDescription className="text-xs">
                    {formatDay(today)} · valid {settings.validDays} days
                  </DialogDescription>
                </div>
                <div className="text-right text-sm">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Bill to
                  </p>
                  <p className="mt-1 font-medium text-slate-950">
                    {enquiry.name}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {[
                      enquiry.shootType && shootTypeLabels[enquiry.shootType],
                      enquiry.eventDate && formatDay(enquiry.eventDate),
                      enquiry.venue,
                    ]
                      .filter(Boolean)
                      .join(" · ") || enquiry.contact}
                  </p>
                  {enquiry.budget ? (
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Budget {formatInr(enquiry.budget)}
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="space-y-4 px-6 py-5">
                {/* Start from: last quote, a saved template, or blank. */}
                <div>
                  <p className="text-xs font-medium text-slate-700">
                    Start from
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {previous && (
                      <SourceChip
                        active={source === "previous"}
                        onClick={() => pickSource("previous")}
                      >
                        Last quote ({formatInr(previous.total)})
                      </SourceChip>
                    )}
                    {templates.map((template) => (
                      <SourceChip
                        key={template.id}
                        active={source === `template:${template.id}`}
                        onClick={() => pickSource(`template:${template.id}`)}
                        onRemove={() =>
                          run(
                            () =>
                              apiClient.studio["quote-templates"][
                                ":id"
                              ].$delete({ param: { id: template.id } }),
                            { success: `Template “${template.name}” deleted` },
                          ).then((ok) => {
                            if (ok && source === `template:${template.id}`) {
                              pickSource("blank");
                            }
                          })
                        }
                      >
                        {template.name}
                      </SourceChip>
                    ))}
                    <SourceChip
                      active={source === "blank"}
                      onClick={() => pickSource("blank")}
                    >
                      Custom (blank)
                    </SourceChip>
                  </div>
                  {!previous && templates.length === 0 && (
                    <p className="mt-1.5 text-xs text-muted-foreground">
                      Build this one, then tick “Save as template” below to send
                      it in one tap next time.
                    </p>
                  )}
                </div>

                {settings.rateCard.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    <span className="py-1 text-xs text-muted-foreground">
                      Tap to add:
                    </span>
                    {settings.rateCard.map((rate) => (
                      <button
                        key={rate.id}
                        type="button"
                        onClick={() => addLine(rate.name, rate.unitPrice)}
                        className="rounded-full border border-slate-200 px-2.5 py-1 text-xs transition-colors hover:border-primary hover:text-primary"
                      >
                        {rate.name}
                        <span className="ml-1 text-muted-foreground">
                          {formatInr(rate.unitPrice, true)}
                        </span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    Tip: add your services and prices in{" "}
                    <Link
                      href={"/studio/settings" as Route}
                      className="text-primary hover:underline"
                    >
                      Settings
                    </Link>{" "}
                    to add them here in one tap.
                  </p>
                )}

                {/* Line items */}
                <div className="overflow-hidden rounded-lg border border-slate-200">
                  <div className="grid grid-cols-[1fr_56px_96px_32px] gap-2 bg-slate-50 px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500 sm:grid-cols-[1fr_56px_110px_100px_32px]">
                    <span>Item</span>
                    <span>Qty</span>
                    <span>Rate ₹</span>
                    <span className="hidden text-right sm:block">Amount</span>
                    <span />
                  </div>
                  <div className="divide-y divide-slate-100">
                    {lines.map((line) => (
                      <div
                        key={line.key}
                        className="grid grid-cols-[1fr_56px_96px_32px] items-center gap-2 px-3 py-2 sm:grid-cols-[1fr_56px_110px_100px_32px]"
                      >
                        <Input
                          value={line.description}
                          onChange={(e) =>
                            updateLine(line.key, {
                              description: e.target.value,
                            })
                          }
                          list={listId}
                          maxLength={200}
                          placeholder="Candid photography – wedding day"
                          aria-label="Item"
                          className="h-8"
                        />
                        <Input
                          value={line.quantity}
                          onChange={(e) =>
                            updateLine(line.key, {
                              quantity: Math.max(
                                1,
                                toNumber(e.target.value) || 1,
                              ),
                            })
                          }
                          inputMode="numeric"
                          aria-label="Quantity"
                          className="h-8"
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
                          className="h-8"
                        />
                        <span className="hidden text-right text-sm tabular-nums sm:block">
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
                  </div>
                  <div className="border-t border-slate-100 px-3 py-2">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => addLine()}
                    >
                      <Plus />
                      Add line
                    </Button>
                  </div>
                  <datalist id={listId}>
                    {settings.rateCard.map((rate) => (
                      <option key={rate.id} value={rate.name} />
                    ))}
                  </datalist>
                </div>

                {/* Totals */}
                <div className="ml-auto w-full max-w-xs space-y-2 text-sm">
                  <Row label="Subtotal">{formatInr(totals.subtotal)}</Row>
                  <Row label="Discount (₹)">
                    <Input
                      value={discount || ""}
                      onChange={(e) => setDiscount(toNumber(e.target.value))}
                      inputMode="numeric"
                      placeholder="0"
                      className="h-8 w-28 text-right"
                      aria-label="Discount"
                    />
                  </Row>
                  <Row label="GST (%)">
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
                  </Row>
                  {totals.tax > 0 && (
                    <Row label="GST">{formatInr(totals.tax)}</Row>
                  )}
                  <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-semibold">
                    <span>Total</span>
                    <span className="tabular-nums">
                      {formatInr(totals.total)}
                    </span>
                  </div>
                </div>

                {/* Save for next time */}
                <div className="flex flex-wrap items-center gap-3">
                  <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      checked={saveTemplate}
                      onChange={(e) => setSaveTemplate(e.target.checked)}
                      className="size-4 accent-primary"
                    />
                    Save as template
                  </label>
                  {saveTemplate && (
                    <Input
                      value={templateName}
                      onChange={(e) => setTemplateName(e.target.value)}
                      maxLength={80}
                      placeholder="e.g. Wedding – Gold package"
                      aria-label="Template name"
                      className="h-8 max-w-64"
                      required
                    />
                  )}
                </div>

                {/* First follow-up */}
                <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-3">
                  <p className="text-xs font-medium text-slate-700">
                    Remind me to follow up
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {FOLLOW_UP_OPTIONS.map((option) => (
                      <button
                        key={option.label}
                        type="button"
                        onClick={() => setFollowUpDays(option.days)}
                        className={cn(
                          "rounded-full border px-3 py-1 text-xs transition-colors",
                          followUpDays === option.days
                            ? "border-primary bg-primary/5 font-medium text-primary"
                            : "border-slate-200 bg-white text-slate-600 hover:border-slate-300",
                        )}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 border-t border-slate-200 px-6 py-4">
              <Button asChild variant="link" size="sm" className="px-0">
                <Link
                  href={`/studio/quotations/new?enquiry=${enquiry.id}` as Route}
                >
                  Open full builder
                </Link>
              </Button>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setOpen(false)}
                  disabled={isPending}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={isPending || totals.subtotal === 0}
                >
                  {isPending
                    ? "Creating…"
                    : revision > 1
                      ? "Send revised quote"
                      : "Create & share"}
                </Button>
              </div>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Row({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-muted-foreground">{label}</span>
      <span className="tabular-nums">{children}</span>
    </div>
  );
}

function SourceChip({
  active,
  onClick,
  onRemove,
  children,
}: {
  active: boolean;
  onClick: () => void;
  onRemove?: () => void;
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border text-xs transition-colors",
        active
          ? "border-primary bg-primary/5 font-medium text-primary"
          : "border-slate-200 text-slate-600 hover:border-slate-300",
      )}
    >
      <button type="button" onClick={onClick} className="py-1 pr-1 pl-3">
        {children}
      </button>
      {onRemove ? (
        <button
          type="button"
          onClick={onRemove}
          aria-label="Delete template"
          className="mr-1 rounded-full p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
        >
          <X className="size-3" />
        </button>
      ) : (
        <span className="w-2" />
      )}
    </span>
  );
}
