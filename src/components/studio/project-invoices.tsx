"use client";

import {
  BadgeCheck,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  MessageCircle,
  MoreHorizontal,
  Plus,
  Send,
  Trash2,
  X,
} from "lucide-react";
import type * as React from "react";
import { useEffect, useId, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { apiClient } from "@/lib/api-client";
import {
  addDays,
  formatDay,
  formatInr,
  paymentModeLabels,
  todayKey,
} from "@/lib/studio";
import { invoiceStatusLabels, invoiceStatusStyles } from "@/lib/studio-invoice";
import { cn } from "@/lib/utils";
import type { StudioInvoiceView } from "@/server/services/studio-invoices";
import type { InvoiceDue, PaymentMode } from "@/zod/schema/studio";
import type { InvoiceKind } from "@/zod/schema/studio-invoice";
import {
  type PaymentDetails,
  PaymentDetailsForm,
} from "./payment-details-form";
import { useStudioAction } from "./studio-form";

export type InvoiceSplitOption = {
  id: string;
  label: string;
  /** Still to collect on this instalment. */
  remaining: number;
  dueDate: string | null;
};

const selectClass =
  "h-10 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

function appOrigin() {
  return typeof window === "undefined" ? "" : window.location.origin;
}

function invoiceUrl(token: string) {
  return `${appOrigin()}/i/${token}`;
}

function whatsappShare(invoice: StudioInvoiceView, studioName: string) {
  const text = `Hi ${invoice.clientName}, here's invoice ${invoice.displayNumber} from ${studioName} for ${invoice.title}: ${formatInr(invoice.balance)}${invoice.dueDate ? ` due ${formatDay(invoice.dueDate)}` : ""}. View and pay by UPI: ${invoiceUrl(invoice.token)}`;
  const digits = (invoice.clientPhone ?? "").replace(/\D/g, "");
  const to = digits.length === 10 ? `91${digits}` : digits;
  return `https://wa.me/${to}?text=${encodeURIComponent(text)}`;
}

function defaultDueDate(dueIn: InvoiceDue) {
  if (dueIn === "custom") return "";
  if (dueIn === "on_receipt") return todayKey();
  return addDays(todayKey(), Number(dueIn));
}

/**
 * Invoices for one project (Payments tab): create from an instalment or a
 * custom amount, share by link/WhatsApp, and mark paid when money arrives.
 */
export function ProjectInvoices({
  projectId,
  projectName,
  studioName,
  invoices,
  splits,
  taxPercent,
  paymentModes,
  paymentDetails,
  dueIn,
  createFor,
  onCreateForHandled,
}: {
  projectId: string;
  projectName: string;
  studioName: string;
  invoices: StudioInvoiceView[];
  splits: InvoiceSplitOption[];
  /** Project GST: instalment amounts already include it. */
  taxPercent: number;
  paymentModes: PaymentMode[];
  paymentDetails: PaymentDetails & { ready: boolean };
  dueIn: InvoiceDue;
  /** Set by "Invoice" on a payment-plan row to open the dialog for it. */
  createFor: string | "custom" | null;
  onCreateForHandled: () => void;
}) {
  const [creating, setCreating] = useState<string | "custom" | null>(null);
  const [shared, setShared] = useState<StudioInvoiceView | null>(null);

  useEffect(() => {
    if (createFor) {
      setCreating(createFor);
      onCreateForHandled();
    }
  }, [createFor, onCreateForHandled]);

  const open = invoices.filter((row) => row.displayStatus !== "void");

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            Invoices{open.length ? ` (${open.length})` : ""}
          </h3>
          <p className="text-xs text-muted-foreground">
            Send an invoice with a UPI QR. Mark it paid when the money arrives.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => setCreating("custom")}
        >
          <Plus />
          New invoice
        </Button>
      </div>

      <InvoiceList
        invoices={invoices}
        studioName={studioName}
        paymentModes={paymentModes}
        shared={shared}
        onShare={setShared}
        empty={
          <p className="mt-3 rounded-xl border border-dashed border-slate-300 px-4 py-5 text-center text-sm text-muted-foreground">
            No invoices yet. Tap <span className="font-medium">Invoice</span> on
            an instalment above, or create a custom one.
          </p>
        }
      />

      <CreateInvoiceDialog
        open={creating !== null}
        initial={creating}
        onClose={() => setCreating(null)}
        onCreated={(invoice) => {
          setCreating(null);
          if (invoice.status === "sent") setShared(invoice);
        }}
        projectId={projectId}
        projectName={projectName}
        studioName={studioName}
        splits={splits}
        taxPercent={taxPercent}
        paymentDetails={paymentDetails}
        dueIn={dueIn}
      />
    </div>
  );
}

/**
 * Invoice rows with "client says paid" banners, mark paid and share. Used in
 * a project's Payments tab and on /studio/invoices.
 */
export function InvoiceList({
  invoices,
  studioName,
  paymentModes,
  projectNames,
  shared: sharedProp,
  onShare,
  empty,
}: {
  invoices: StudioInvoiceView[];
  studioName: string;
  paymentModes: PaymentMode[];
  /** projectId -> name, to show which project each invoice is for. */
  projectNames?: Record<string, string>;
  shared?: StudioInvoiceView | null;
  onShare?: (invoice: StudioInvoiceView | null) => void;
  empty?: React.ReactNode;
}) {
  const [paying, setPaying] = useState<StudioInvoiceView | null>(null);
  const [ownShared, setOwnShared] = useState<StudioInvoiceView | null>(null);
  const shared = onShare ? (sharedProp ?? null) : ownShared;
  const setShared = onShare ?? setOwnShared;
  const claims = invoices.filter((row) => row.clientClaim && row.balance > 0);

  return (
    <>
      {claims.map((invoice) => (
        <div
          key={`claim-${invoice.id}`}
          className="mt-3 flex flex-wrap items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm"
        >
          <BadgeCheck className="size-4 shrink-0 text-amber-700" />
          <p className="min-w-0 flex-1 text-amber-900">
            <span className="font-medium">{invoice.clientName}</span> says{" "}
            {invoice.displayNumber} is paid
            {invoice.clientClaim?.reference
              ? ` · ref ${invoice.clientClaim.reference}`
              : ""}
            . Check your account, then confirm.
          </p>
          <Button size="sm" onClick={() => setPaying(invoice)}>
            Confirm payment
          </Button>
        </div>
      ))}

      {invoices.length === 0 ? (
        empty
      ) : (
        <ul className="mt-3 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
          {invoices.map((invoice) => (
            <InvoiceRow
              key={invoice.id}
              invoice={invoice}
              projectName={projectNames?.[invoice.projectId]}
              onPay={() => setPaying(invoice)}
              onShare={() => setShared(invoice)}
            />
          ))}
        </ul>
      )}

      <RecordPaymentDialog
        invoice={paying}
        modes={paymentModes}
        onClose={() => setPaying(null)}
      />
      <ShareInvoiceDialog
        invoice={shared}
        studioName={studioName}
        onClose={() => setShared(null)}
      />
    </>
  );
}

function InvoiceRow({
  invoice,
  projectName,
  onPay,
  onShare,
}: {
  invoice: StudioInvoiceView;
  projectName?: string;
  onPay: () => void;
  onShare: () => void;
}) {
  const action = useStudioAction();
  const canPay = invoice.balance > 0 && invoice.displayStatus !== "void";
  const noPayments = invoice.payments.length === 0;

  return (
    <li className="flex flex-wrap items-center gap-3 px-4 py-3">
      <FileText className="size-4 shrink-0 text-slate-400" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-slate-900">
          {invoice.displayNumber} · {invoice.title}
        </p>
        {projectName && (
          <a
            href={`/studio/projects/${invoice.projectId}?tab=payments`}
            className="block truncate text-xs text-slate-600 hover:text-primary"
          >
            {invoice.clientName} · {projectName}
          </a>
        )}
        <p className="text-xs text-muted-foreground">
          <span
            className={cn(
              "mr-1.5 rounded-full px-1.5 py-px text-[11px] font-medium",
              invoiceStatusStyles[invoice.displayStatus],
            )}
          >
            {invoiceStatusLabels[invoice.displayStatus]}
          </span>
          {invoice.paid > 0 && invoice.balance > 0
            ? `${formatInr(invoice.paid)} paid · ${formatInr(invoice.balance)} due`
            : invoice.dueDate && invoice.balance > 0
              ? `Due ${formatDay(invoice.dueDate)}`
              : null}
        </p>
      </div>
      <span className="text-sm font-semibold tabular-nums">
        {formatInr(invoice.total)}
      </span>
      {canPay && invoice.status !== "draft" && (
        <Button
          size="sm"
          variant="outline"
          className="border-emerald-300 text-emerald-700 hover:bg-emerald-50"
          onClick={onPay}
        >
          Mark paid
        </Button>
      )}
      {invoice.status === "draft" && (
        <Button
          size="sm"
          disabled={action.isPending}
          onClick={() =>
            action.run(
              () =>
                apiClient.studio.invoices[":id"].status.$patch({
                  param: { id: invoice.id },
                  json: { status: "sent" },
                }),
              {
                success: invoice.clientEmail
                  ? "Invoice sent by email"
                  : "Invoice marked as sent",
                onSuccess: () => onShare(),
              },
            )
          }
        >
          <Send />
          Send
        </Button>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="icon-sm" variant="ghost" aria-label="More">
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {invoice.status !== "draft" && (
            <>
              <DropdownMenuItem onSelect={onShare}>
                <MessageCircle />
                Share with client
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <a
                  href={`/i/${invoice.token}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  <ExternalLink />
                  Open client page
                </a>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <a
                  href={`/api/studio-public/invoices/${invoice.token}/pdf?download=1`}
                >
                  <Download />
                  Download PDF
                </a>
              </DropdownMenuItem>
            </>
          )}
          {invoice.payments.length > 0 && (
            <>
              <DropdownMenuSeparator />
              {invoice.payments.map((payment) => (
                <DropdownMenuItem
                  key={payment.id}
                  onSelect={() =>
                    action.run(
                      () =>
                        apiClient.studio.invoices[":id"].payments[
                          ":paymentId"
                        ].$delete({
                          param: { id: invoice.id, paymentId: payment.id },
                        }),
                      { success: "Payment removed" },
                    )
                  }
                >
                  <X />
                  Undo {formatInr(payment.amount)} ({formatDay(payment.date)})
                </DropdownMenuItem>
              ))}
            </>
          )}
          {noPayments && invoice.status !== "void" && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onSelect={() =>
                  action.run(
                    () =>
                      apiClient.studio.invoices[":id"].status.$patch({
                        param: { id: invoice.id },
                        json: { status: "void" },
                      }),
                    { success: "Invoice cancelled" },
                  )
                }
              >
                <X />
                Cancel invoice
              </DropdownMenuItem>
            </>
          )}
          {noPayments && (
            <DropdownMenuItem
              className="text-red-600 focus:text-red-700"
              onSelect={() =>
                action.run(
                  () =>
                    apiClient.studio.invoices[":id"].$delete({
                      param: { id: invoice.id },
                    }),
                  { success: "Invoice deleted" },
                )
              }
            >
              <Trash2 />
              Delete
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}

type DraftItem = { key: string; description: string; amount: string };

function kindForSplit(index: number, count: number): InvoiceKind {
  if (index === 0) return "advance";
  if (index === count - 1) return "final";
  return "instalment";
}

function CreateInvoiceDialog({
  open,
  initial,
  onClose,
  onCreated,
  projectId,
  projectName,
  studioName,
  splits,
  taxPercent: projectTax,
  paymentDetails,
  dueIn,
}: {
  open: boolean;
  initial: string | "custom" | null;
  onClose: () => void;
  onCreated: (invoice: StudioInvoiceView) => void;
  projectId: string;
  projectName: string;
  studioName: string;
  splits: InvoiceSplitOption[];
  taxPercent: number;
  paymentDetails: PaymentDetails & { ready: boolean };
  dueIn: InvoiceDue;
}) {
  const ids = {
    source: useId(),
    title: useId(),
    due: useId(),
    tax: useId(),
    notes: useId(),
  };
  const action = useStudioAction();
  const [needsDetails, setNeedsDetails] = useState(!paymentDetails.ready);
  const [source, setSource] = useState<string>("custom");
  const [title, setTitle] = useState("");
  const [items, setItems] = useState<DraftItem[]>([]);
  const [tax, setTax] = useState("0");
  const [dueDate, setDueDate] = useState("");
  const [notes, setNotes] = useState("");

  useEffect(
    () => setNeedsDetails(!paymentDetails.ready),
    [paymentDetails.ready],
  );

  // Prefill whenever the dialog opens or the "Bill for" choice changes.
  function applySource(next: string) {
    setSource(next);
    const index = splits.findIndex((split) => split.id === next);
    const split = splits[index];
    if (split) {
      setTitle(split.label);
      setItems([
        {
          key: "1",
          description: `${projectName} · ${split.label}`,
          amount: String(split.remaining),
        },
      ]);
      // Instalments come from the project total, which already has GST.
      setTax("0");
      setDueDate(split.dueDate ?? defaultDueDate(dueIn));
    } else {
      setTitle(projectName);
      setItems([{ key: "1", description: projectName, amount: "" }]);
      setTax(projectTax ? String(projectTax) : "0");
      setDueDate(defaultDueDate(dueIn));
    }
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: prefill on open only
  useEffect(() => {
    if (!open) return;
    const firstUnpaid = splits.find((split) => split.remaining > 0);
    applySource(
      initial && initial !== "custom"
        ? initial
        : initial === "custom"
          ? "custom"
          : (firstUnpaid?.id ?? "custom"),
    );
    setNotes("");
  }, [open, initial]);

  const subtotal = items.reduce(
    (sum, item) => sum + (Number(item.amount) || 0),
    0,
  );
  const taxRate = Math.min(100, Math.max(0, Number(tax) || 0));
  const total = subtotal + Math.round((subtotal * taxRate) / 100);
  const splitIndex = splits.findIndex((split) => split.id === source);

  async function submit(send: boolean) {
    const cleanItems = items
      .map((item) => ({
        description: item.description.trim(),
        amount: Math.round(Number(item.amount) || 0),
      }))
      .filter((item) => item.description && item.amount > 0);
    if (cleanItems.length === 0) {
      toast.error("Add at least one item with an amount.");
      return;
    }
    await action.run<StudioInvoiceView>(
      () =>
        apiClient.studio.invoices.$post({
          json: {
            projectId,
            kind:
              splitIndex >= 0
                ? kindForSplit(splitIndex, splits.length)
                : "custom",
            splitId: splitIndex >= 0 ? source : null,
            title: title.trim() || projectName,
            items: cleanItems,
            taxPercent: taxRate,
            dueDate,
            notes: notes.trim() || null,
            send,
          },
        }),
      {
        success: send ? "Invoice created and sent" : "Draft saved",
        onSuccess: (invoice) => onCreated(invoice),
      },
    );
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-xl">
        {needsDetails ? (
          <>
            <DialogTitle>How should clients pay you?</DialogTitle>
            <DialogDescription>
              Add this once. It's printed on every invoice with a QR your client
              can scan. You can change it any time in Settings → Payment &
              invoice.
            </DialogDescription>
            <div className="mt-2">
              <PaymentDetailsForm
                studioName={studioName}
                defaults={paymentDetails}
                submitLabel="Save & continue"
                onSaved={() => setNeedsDetails(false)}
                onCancel={onClose}
              />
            </div>
          </>
        ) : (
          <>
            <DialogTitle>New invoice</DialogTitle>
            <DialogDescription>
              For {projectName}. Your client gets a link with a UPI QR and a
              PDF.
            </DialogDescription>

            <div className="mt-2 space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor={ids.source}
                  className="text-xs font-medium text-slate-700"
                >
                  Bill for
                </label>
                <select
                  id={ids.source}
                  value={source}
                  onChange={(e) => applySource(e.target.value)}
                  className={selectClass}
                >
                  {splits.map((split) => (
                    <option
                      key={split.id}
                      value={split.id}
                      disabled={split.remaining <= 0}
                    >
                      {split.label} ·{" "}
                      {split.remaining > 0
                        ? formatInr(split.remaining)
                        : "paid"}
                    </option>
                  ))}
                  <option value="custom">Custom amount</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor={ids.title}
                  className="text-xs font-medium text-slate-700"
                >
                  Title
                </label>
                <Input
                  id={ids.title}
                  value={title}
                  onChange={(e) => setTitle(e.target.value.slice(0, 120))}
                  className="h-10"
                />
              </div>

              <div className="space-y-2">
                <p className="text-xs font-medium text-slate-700">Items</p>
                {items.map((item, index) => (
                  <div key={item.key} className="flex gap-2">
                    <Input
                      value={item.description}
                      aria-label={`Item ${index + 1}`}
                      onChange={(e) =>
                        setItems(
                          items.map((row) =>
                            row.key === item.key
                              ? {
                                  ...row,
                                  description: e.target.value.slice(0, 200),
                                }
                              : row,
                          ),
                        )
                      }
                      placeholder="Description"
                      className="h-10 flex-1"
                    />
                    <Input
                      value={item.amount}
                      inputMode="numeric"
                      aria-label={`Amount ${index + 1}`}
                      onChange={(e) =>
                        setItems(
                          items.map((row) =>
                            row.key === item.key
                              ? {
                                  ...row,
                                  amount: e.target.value
                                    .replace(/\D/g, "")
                                    .slice(0, 10),
                                }
                              : row,
                          ),
                        )
                      }
                      placeholder="₹"
                      className="h-10 w-32 text-right tabular-nums"
                    />
                    {items.length > 1 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label="Remove item"
                        onClick={() =>
                          setItems(items.filter((row) => row.key !== item.key))
                        }
                      >
                        <X />
                      </Button>
                    )}
                  </div>
                ))}
                {items.length < 30 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      setItems([
                        ...items,
                        {
                          key: String(Date.now()),
                          description: "",
                          amount: "",
                        },
                      ])
                    }
                  >
                    <Plus />
                    Add item
                  </Button>
                )}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label
                    htmlFor={ids.tax}
                    className="text-xs font-medium text-slate-700"
                  >
                    GST on top (%)
                  </label>
                  <Input
                    id={ids.tax}
                    inputMode="decimal"
                    value={tax}
                    onChange={(e) =>
                      setTax(e.target.value.replace(/[^\d.]/g, "").slice(0, 5))
                    }
                    className="h-10"
                  />
                  {splitIndex >= 0 && projectTax > 0 && (
                    <p className="text-[11px] text-muted-foreground">
                      This instalment already includes {projectTax}% GST.
                    </p>
                  )}
                </div>
                <div className="space-y-1.5">
                  <label
                    htmlFor={ids.due}
                    className="text-xs font-medium text-slate-700"
                  >
                    Due date
                  </label>
                  <Input
                    id={ids.due}
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="h-10"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor={ids.notes}
                  className="text-xs font-medium text-slate-700"
                >
                  Note to client{" "}
                  <span className="font-normal text-muted-foreground">
                    (optional)
                  </span>
                </label>
                <Textarea
                  id={ids.notes}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value.slice(0, 500))}
                  rows={2}
                  placeholder="Thank you for choosing us!"
                />
              </div>

              <div className="flex items-center justify-between rounded-lg bg-slate-50 px-4 py-3 text-sm">
                <span className="text-muted-foreground">Total</span>
                <span className="text-lg font-semibold tabular-nums">
                  {formatInr(total)}
                </span>
              </div>

              <div className="flex flex-wrap justify-end gap-2">
                <Button
                  variant="outline"
                  disabled={action.isPending}
                  onClick={() => submit(false)}
                >
                  Save draft
                </Button>
                <Button
                  disabled={action.isPending || total <= 0}
                  onClick={() => submit(true)}
                >
                  {action.isPending ? (
                    <Loader2 className="animate-spin" />
                  ) : (
                    <Send />
                  )}
                  Create & send
                </Button>
              </div>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function RecordPaymentDialog({
  invoice,
  modes,
  onClose,
}: {
  invoice: StudioInvoiceView | null;
  modes: PaymentMode[];
  onClose: () => void;
}) {
  const ids = { amount: useId(), date: useId(), mode: useId(), ref: useId() };
  const action = useStudioAction();
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayKey());
  const [mode, setMode] = useState<PaymentMode>(modes[0] ?? "upi");
  const [reference, setReference] = useState("");

  useEffect(() => {
    if (!invoice) return;
    setAmount(String(invoice.balance));
    setDate(todayKey());
    setMode(modes.includes("upi") ? "upi" : (modes[0] ?? "upi"));
    setReference(invoice.clientClaim?.reference ?? "");
  }, [invoice, modes]);

  if (!invoice) return null;
  const value = Number(amount) || 0;

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogTitle>Mark {invoice.displayNumber} paid</DialogTitle>
        <DialogDescription>
          {formatInr(invoice.balance)} due from {invoice.clientName}. Part
          payments add up until it's fully paid. This also adds the payment to
          Finances.
        </DialogDescription>
        <div className="mt-2 grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label
              htmlFor={ids.amount}
              className="text-xs font-medium text-slate-700"
            >
              Amount received (₹)
            </label>
            <Input
              id={ids.amount}
              inputMode="numeric"
              value={amount}
              onChange={(e) =>
                setAmount(e.target.value.replace(/\D/g, "").slice(0, 10))
              }
              className="h-10 font-semibold"
            />
          </div>
          <div className="space-y-1.5">
            <label
              htmlFor={ids.date}
              className="text-xs font-medium text-slate-700"
            >
              Received on
            </label>
            <Input
              id={ids.date}
              type="date"
              value={date}
              max={todayKey()}
              onChange={(e) => setDate(e.target.value)}
              className="h-10"
            />
          </div>
          <div className="space-y-1.5">
            <label
              htmlFor={ids.mode}
              className="text-xs font-medium text-slate-700"
            >
              Paid via
            </label>
            <select
              id={ids.mode}
              value={mode}
              onChange={(e) => setMode(e.target.value as PaymentMode)}
              className={selectClass}
            >
              {modes.map((option) => (
                <option key={option} value={option}>
                  {paymentModeLabels[option]}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <label
              htmlFor={ids.ref}
              className="text-xs font-medium text-slate-700"
            >
              UTR / reference
            </label>
            <Input
              id={ids.ref}
              value={reference}
              onChange={(e) => setReference(e.target.value.slice(0, 80))}
              placeholder="Optional"
              className="h-10"
            />
          </div>
        </div>
        <div className="mt-2 flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={action.isPending || value <= 0 || value > invoice.balance}
            onClick={() =>
              action.run(
                () =>
                  apiClient.studio.invoices[":id"].payments.$post({
                    param: { id: invoice.id },
                    json: {
                      amount: value,
                      date,
                      mode,
                      reference: reference || null,
                    },
                  }),
                {
                  success:
                    value >= invoice.balance
                      ? "Marked paid. Receipt emailed to the client."
                      : `${formatInr(value)} recorded`,
                  onSuccess: onClose,
                },
              )
            }
          >
            {action.isPending && <Loader2 className="animate-spin" />}
            {value >= invoice.balance
              ? "Mark fully paid"
              : "Record part payment"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function ShareInvoiceDialog({
  invoice,
  studioName,
  onClose,
}: {
  invoice: StudioInvoiceView | null;
  studioName: string;
  onClose: () => void;
}) {
  if (!invoice) return null;
  const url = invoiceUrl(invoice.token);
  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogTitle>Share {invoice.displayNumber}</DialogTitle>
        <DialogDescription>
          {invoice.clientEmail
            ? `We've emailed it to ${invoice.clientEmail}. You can also send it on WhatsApp.`
            : "Send the link to your client. They can pay by UPI and download the PDF."}
        </DialogDescription>
        <div className="mt-2 flex items-center gap-2">
          <div className="min-w-0 flex-1 truncate rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-muted-foreground">
            {url}
          </div>
          <Button
            variant="outline"
            onClick={async () => {
              await navigator.clipboard.writeText(url);
              toast.success("Link copied");
            }}
          >
            <Copy />
            Copy
          </Button>
        </div>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          <Button
            asChild
            className="bg-[#25D366] text-white hover:bg-[#1ebe5b]"
          >
            <a
              href={whatsappShare(invoice, studioName)}
              target="_blank"
              rel="noreferrer"
            >
              <MessageCircle />
              Send on WhatsApp
            </a>
          </Button>
          <Button asChild variant="outline">
            <a
              href={`/api/studio-public/invoices/${invoice.token}/pdf`}
              target="_blank"
              rel="noreferrer"
            >
              <FileText />
              View PDF
            </a>
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
