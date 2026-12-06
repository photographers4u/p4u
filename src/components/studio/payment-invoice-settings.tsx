"use client";

import {
  Check,
  ChevronDown,
  Loader2,
  Pencil,
  Plus,
  Save,
  Trash2,
} from "lucide-react";
import { useRouter } from "next/navigation";
import type * as React from "react";
import { useId, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { apiClient } from "@/lib/api-client";
import { readApiResponse } from "@/lib/api-response";
import {
  describeSplitDue,
  formatInvoiceNumber,
  invoiceDueLabels,
  paymentModeLabels,
} from "@/lib/studio";
import { hasPaymentDetails } from "@/lib/studio-invoice";
import { cn } from "@/lib/utils";
import {
  type InvoiceDue,
  type InvoiceSettings,
  invoiceDueValues,
  type PaymentMode,
  paymentModeValues,
  type SplitDue,
  type SplitTemplate,
} from "@/zod/schema/studio";
import { PaymentDetailsForm } from "./payment-details-form";

const selectClass =
  "h-9 w-full rounded-md border border-input bg-white px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

function newId() {
  return crypto.randomUUID().slice(0, 18);
}

async function put(
  request: () => Promise<Response>,
  success: string,
): Promise<boolean> {
  try {
    const response = await request();
    const { errorMessage } = await readApiResponse(response);
    if (!response.ok) {
      toast.error(errorMessage ?? "Couldn't save.");
      return false;
    }
    toast.success(success);
    return true;
  } catch {
    toast.error("Network error. Please try again.");
    return false;
  }
}

export function PaymentInvoiceSettings({
  splits: savedSplits,
  modes: savedModes,
  invoice: savedInvoice,
  studioName,
  quoteDefaults,
}: {
  splits: SplitTemplate[];
  modes: PaymentMode[];
  invoice: InvoiceSettings;
  studioName: string;
  /** Existing quotation defaults form, kept as its own section. */
  quoteDefaults: React.ReactNode;
}) {
  const router = useRouter();
  const paymentReady = hasPaymentDetails(savedInvoice);
  return (
    <div className="max-w-3xl space-y-3">
      <div id="get-paid" className="scroll-mt-20">
        <Section
          title={paymentReady ? "Get paid" : "Get paid · set this up first"}
          description={
            paymentReady
              ? "Your UPI ID, QR and bank details, shown on every invoice."
              : "Add your UPI ID, QR or bank details so clients can pay your invoices."
          }
          defaultOpen={!paymentReady}
        >
          <PaymentDetailsForm
            studioName={studioName}
            defaults={{
              upiId: savedInvoice.upiId ?? null,
              upiName: savedInvoice.upiName ?? null,
              upiQrUrl: savedInvoice.upiQrUrl ?? null,
              bankDetails: savedInvoice.bankDetails ?? null,
            }}
            onSaved={() => router.refresh()}
          />
        </Section>
      </div>
      <Section
        title="Payment split"
        description="Default instalments used to create a project's payment schedule."
        defaultOpen
      >
        <SplitEditor splits={savedSplits} modes={savedModes} />
      </Section>
      <Section
        title="Payment modes"
        description="Options shown in the “Paid via” dropdown when recording a payment."
      >
        <ModesEditor modes={savedModes} splits={savedSplits} />
      </Section>
      <Section
        title="Invoice settings"
        description="Numbering, GST, due dates and notes on invoices and receipts."
      >
        <InvoiceEditor invoice={savedInvoice} splits={savedSplits} />
      </Section>
      <Section
        title="Quotation defaults"
        description="Validity, tax, payment policy and your rate card for quotations."
      >
        {quoteDefaults}
      </Section>
    </div>
  );
}

function Section({
  title,
  description,
  defaultOpen,
  children,
}: {
  title: string;
  description: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  return (
    <details
      open={defaultOpen}
      className="group rounded-xl border border-slate-200 bg-white shadow-xs"
    >
      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 marker:hidden">
        <span>
          <span className="block font-semibold text-slate-950">{title}</span>
          <span className="mt-0.5 block text-sm text-muted-foreground">
            {description}
          </span>
        </span>
        <ChevronDown className="size-4 shrink-0 text-slate-400 transition-transform group-open:rotate-180" />
      </summary>
      <div className="border-t border-slate-100 px-5 py-5">{children}</div>
    </details>
  );
}

// ---------------------------------------------------------------------------
// Payment split
// ---------------------------------------------------------------------------

function SplitEditor({
  splits: saved,
  modes,
}: {
  splits: SplitTemplate[];
  modes: PaymentMode[];
}) {
  const router = useRouter();
  const [splits, setSplits] = useState(saved);
  const [saving, setSaving] = useState(false);
  const total =
    Math.round(splits.reduce((sum, s) => sum + s.percent, 0) * 100) / 100;
  const dirty = JSON.stringify(splits) !== JSON.stringify(saved);
  const ok = splits.length === 0 || total === 100;

  const update = (id: string, patch: Partial<SplitTemplate>) =>
    setSplits((current) =>
      current.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    );

  async function save() {
    if (splits.some((s) => !s.label.trim())) {
      toast.error("Give every split a name.");
      return;
    }
    setSaving(true);
    const saved = await put(
      () =>
        apiClient.studio["payment-settings"].$put({
          json: { splits, modes },
        }),
      "Payment split saved",
    );
    setSaving(false);
    if (saved) router.refresh();
  }

  return (
    <div className="space-y-3">
      <div className="hidden grid-cols-[minmax(0,1fr)_88px_200px_36px] gap-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500 sm:grid">
        <span>Split name</span>
        <span>% of total</span>
        <span>Payment due</span>
        <span />
      </div>
      <ul className="space-y-3">
        {splits.map((split) => (
          <li
            key={split.id}
            className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_88px_200px_36px] sm:items-start sm:gap-3"
          >
            <Input
              aria-label="Split name"
              value={split.label}
              onChange={(e) =>
                update(split.id, { label: e.target.value.slice(0, 120) })
              }
              placeholder="e.g. Advance"
              className="h-9"
            />
            <div className="relative">
              <Input
                aria-label="Percent of total"
                inputMode="decimal"
                value={String(split.percent)}
                onChange={(e) => {
                  const value = Number(
                    e.target.value.replace(/[^\d.]/g, "").slice(0, 5),
                  );
                  update(split.id, {
                    percent: Number.isFinite(value) ? Math.min(100, value) : 0,
                  });
                }}
                className="h-9 pr-6"
              />
              <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-xs text-slate-400">
                %
              </span>
            </div>
            <div>
              <div className="flex gap-2">
                <select
                  aria-label="When it's due"
                  value={split.due}
                  onChange={(e) =>
                    update(split.id, { due: e.target.value as SplitDue })
                  }
                  className={cn(
                    selectClass,
                    split.due === "custom" ? "" : "w-28",
                  )}
                >
                  <option value="before">Before</option>
                  <option value="after">After</option>
                  <option value="custom">Custom date</option>
                </select>
                {split.due !== "custom" && (
                  <div className="flex items-center gap-1.5">
                    <Input
                      aria-label="Days"
                      inputMode="numeric"
                      value={String(split.days)}
                      onChange={(e) =>
                        update(split.id, {
                          days: Math.min(
                            730,
                            Number(e.target.value.replace(/\D/g, "")) || 0,
                          ),
                        })
                      }
                      className="h-9 w-16 text-center"
                    />
                    <span className="text-xs text-muted-foreground">days</span>
                  </div>
                )}
              </div>
              <p className="mt-1 text-[11px] text-muted-foreground">
                {split.due === "custom"
                  ? "Set manually per project"
                  : `${split.due} first event day`}
              </p>
            </div>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Delete ${split.label || "split"}`}
              className="text-red-500 hover:bg-red-50 hover:text-red-600"
              onClick={() =>
                setSplits((current) => current.filter((s) => s.id !== split.id))
              }
            >
              <Trash2 />
            </Button>
          </li>
        ))}
      </ul>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <Button
          variant="outline"
          size="sm"
          onClick={() =>
            setSplits((current) => [
              ...current,
              {
                id: newId(),
                label: `Instalment ${current.length + 1}`,
                percent: Math.max(0, Math.round((100 - total) * 100) / 100),
                due: "after",
                days: 0,
              },
            ])
          }
        >
          <Plus />
          Add split
        </Button>
        <span
          className={cn(
            "text-sm font-medium",
            ok ? "text-emerald-600" : "text-red-600",
          )}
        >
          Total: {total}%{!ok && " (must be 100%)"}
        </span>
      </div>

      <div className="flex justify-end">
        <Button onClick={save} disabled={!dirty || !ok || saving}>
          {saving ? <Loader2 className="animate-spin" /> : <Save />}
          {dirty ? "Save payment split" : "Saved"}
        </Button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Payment modes
// ---------------------------------------------------------------------------

function ModesEditor({
  modes: saved,
  splits,
}: {
  modes: PaymentMode[];
  splits: SplitTemplate[];
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [modes, setModes] = useState(saved);
  const [saving, setSaving] = useState(false);

  if (!editing) {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2">
          {saved.map((mode) => (
            <span
              key={mode}
              className="rounded-full bg-slate-100 px-3 py-1 text-sm font-medium text-slate-700"
            >
              {paymentModeLabels[mode]}
            </span>
          ))}
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            setModes(saved);
            setEditing(true);
          }}
        >
          <Pencil />
          Edit payment modes
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {paymentModeValues.map((mode) => {
          const on = modes.includes(mode);
          return (
            <button
              key={mode}
              type="button"
              aria-pressed={on}
              onClick={() =>
                setModes((current) =>
                  on ? current.filter((m) => m !== mode) : [...current, mode],
                )
              }
              className={cn(
                "flex items-center gap-1 rounded-full border px-3 py-1 text-sm transition-colors",
                on
                  ? "border-primary/40 bg-primary/10 text-primary"
                  : "border-slate-200 text-slate-600 hover:border-slate-300",
              )}
            >
              {on && <Check className="size-3.5" />}
              {paymentModeLabels[mode]}
            </button>
          );
        })}
      </div>
      <p className="text-xs text-muted-foreground">
        Only the modes you pick show up when recording a payment. Payments
        already recorded keep their mode.
      </p>
      <div className="flex gap-2">
        <Button variant="outline" onClick={() => setEditing(false)}>
          Cancel
        </Button>
        <Button
          disabled={modes.length === 0 || saving}
          onClick={async () => {
            setSaving(true);
            const ok = await put(
              () =>
                apiClient.studio["payment-settings"].$put({
                  json: { splits, modes },
                }),
              "Payment modes saved",
            );
            setSaving(false);
            if (ok) {
              setEditing(false);
              router.refresh();
            }
          }}
        >
          {saving && <Loader2 className="animate-spin" />}
          Save modes
        </Button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Invoice settings
// ---------------------------------------------------------------------------

function InvoiceEditor({
  invoice: saved,
  splits,
}: {
  invoice: InvoiceSettings;
  splits: SplitTemplate[];
}) {
  const router = useRouter();
  const ids = {
    prefix: useId(),
    next: useId(),
    terms: useId(),
    due: useId(),
    gst: useId(),
    notes: useId(),
  };
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(saved);
  const [saving, setSaving] = useState(false);
  const set = <K extends keyof InvoiceSettings>(
    key: K,
    value: InvoiceSettings[K],
  ) => setDraft((current) => ({ ...current, [key]: value }));

  const paymentTerms =
    splits.length > 0 ? (
      <ul className="space-y-0.5">
        {splits.map((split) => (
          <li key={split.id}>
            {split.label} — {split.percent}% ({describeSplitDue(split)})
          </li>
        ))}
      </ul>
    ) : (
      "—"
    );

  if (!editing) {
    return (
      <div className="space-y-5">
        <div className="flex justify-end">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setDraft(saved);
              setEditing(true);
            }}
          >
            <Pencil />
            Edit
          </Button>
        </div>
        <dl className="grid gap-x-8 gap-y-4 text-sm sm:grid-cols-2">
          <Item label="Next invoice number">
            {formatInvoiceNumber(saved.prefix, saved.nextNumber)}
          </Item>
          <Item label="Receipt numbering">
            REC-DDMMYYYY-### · automatic, resets daily
          </Item>
          <Item label="Terms">{saved.terms ?? "—"}</Item>
          <Item label="Due in">{invoiceDueLabels[saved.dueIn]}</Item>
          <Item label="GST number">{saved.gstNumber ?? "Not registered"}</Item>
          <Item label="Notes" className="sm:col-span-2">
            <span className="whitespace-pre-line">{saved.notes ?? "—"}</span>
          </Item>
          <Item
            label={
              <>
                Payment terms ·{" "}
                <span className="font-medium text-primary normal-case">
                  synced with payment split
                </span>
              </>
            }
            className="sm:col-span-2"
          >
            {paymentTerms}
          </Item>
          <Item label="Amount in words">
            {saved.showAmountInWords ? "Shown on invoice" : "Hidden"}
          </Item>
        </dl>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Invoice prefix" id={ids.prefix}>
          <Input
            id={ids.prefix}
            value={draft.prefix}
            onChange={(e) =>
              set(
                "prefix",
                e.target.value.replace(/[^A-Za-z0-9/_-]/g, "").slice(0, 20),
              )
            }
            placeholder="INV"
            className="h-9"
          />
        </Field>
        <Field
          label="Next invoice number"
          id={ids.next}
          hint={`Next invoice: ${formatInvoiceNumber(draft.prefix, draft.nextNumber)}`}
        >
          <Input
            id={ids.next}
            inputMode="numeric"
            value={String(draft.nextNumber)}
            onChange={(e) =>
              set(
                "nextNumber",
                Math.max(
                  1,
                  Number(e.target.value.replace(/\D/g, "").slice(0, 7)) || 1,
                ),
              )
            }
            className="h-9"
          />
        </Field>
        <Field label="Terms" id={ids.terms}>
          <Input
            id={ids.terms}
            value={draft.terms ?? ""}
            onChange={(e) => set("terms", e.target.value.slice(0, 300) || null)}
            className="h-9"
          />
        </Field>
        <Field label="Due in" id={ids.due}>
          <select
            id={ids.due}
            value={draft.dueIn}
            onChange={(e) => set("dueIn", e.target.value as InvoiceDue)}
            className={selectClass}
          >
            {invoiceDueValues.map((value) => (
              <option key={value} value={value}>
                {invoiceDueLabels[value]}
              </option>
            ))}
          </select>
        </Field>
        <Field
          label="GST number (GSTIN)"
          id={ids.gst}
          hint="Leave empty if not registered."
        >
          <Input
            id={ids.gst}
            value={draft.gstNumber ?? ""}
            onChange={(e) =>
              set(
                "gstNumber",
                e.target.value
                  .toUpperCase()
                  .replace(/[^0-9A-Z]/g, "")
                  .slice(0, 15) || null,
              )
            }
            placeholder="27ABCDE1234F1Z5"
            className="h-9 font-mono"
          />
        </Field>
        <Field label="Notes" id={ids.notes} className="sm:col-span-2">
          <Textarea
            id={ids.notes}
            value={draft.notes ?? ""}
            onChange={(e) => set("notes", e.target.value.slice(0, 500) || null)}
            rows={2}
            placeholder="Website, phone, anything to print at the bottom"
          />
        </Field>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={draft.showAmountInWords}
          onChange={(e) => set("showAmountInWords", e.target.checked)}
          className="size-4 accent-[var(--primary)]"
        />
        Show the amount in words on invoices
      </label>
      <p className="text-xs text-muted-foreground">
        Payment terms on invoices come from your payment split above.
      </p>
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={() => setEditing(false)}>
          Cancel
        </Button>
        <Button
          disabled={saving}
          onClick={async () => {
            setSaving(true);
            const ok = await put(
              () =>
                apiClient.studio["invoice-settings"].$put({
                  json: { ...draft, gstNumber: draft.gstNumber ?? "" },
                }),
              "Invoice settings saved",
            );
            setSaving(false);
            if (ok) {
              setEditing(false);
              router.refresh();
            }
          }}
        >
          {saving && <Loader2 className="animate-spin" />}
          Save invoice settings
        </Button>
      </div>
    </div>
  );
}

function Item({
  label,
  className,
  children,
}: {
  label: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={className}>
      <dt className="text-[11px] text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-slate-900">{children}</dd>
    </div>
  );
}

function Field({
  label,
  id,
  hint,
  className,
  children,
}: {
  label: string;
  id: string;
  hint?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <label htmlFor={id} className="text-xs font-medium text-slate-700">
        {label}
      </label>
      {children}
      {hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
    </div>
  );
}
