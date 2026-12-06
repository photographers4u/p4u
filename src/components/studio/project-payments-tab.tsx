"use client";

import {
  AlertCircle,
  Check,
  ChevronRight,
  ExternalLink,
  FileText,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type * as React from "react";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiClient } from "@/lib/api-client";
import { readApiResponse } from "@/lib/api-response";
import {
  allocateSplits,
  formatDay,
  formatInr,
  paymentModeLabels,
  resolveSplitDueDate,
  type SplitStatus,
  todayKey,
} from "@/lib/studio";
import { cn } from "@/lib/utils";
import type { StudioTransactionRecord } from "@/server/db/dal/studio-ops";
import type {
  PaymentMode,
  PaymentSplit,
  ProjectPaymentsInput,
  SplitTemplate,
} from "@/zod/schema/studio";
import { DeleteTransactionButton } from "./delete-transaction-button";
import { type InvoiceSplitOption, ProjectInvoices } from "./project-invoices";
import { useStudioAction } from "./studio-form";
import { StudioCard } from "./studio-ui";
import { TransactionSheet } from "./transaction-sheet";

type Option = { id: string; name: string };

const STATUS_STYLES: Record<SplitStatus, { label: string; className: string }> =
  {
    paid: { label: "Paid", className: "text-emerald-600" },
    partial: { label: "Part paid", className: "text-blue-600" },
    overdue: { label: "Overdue", className: "text-red-600" },
    pending: { label: "Pending", className: "text-amber-600" },
  };

function newId() {
  return crypto.randomUUID().slice(0, 18);
}

/** Splits `total` by weights, rounding to rupees; the last absorbs the rest. */
function distribute(total: number, weights: number[]) {
  const safe = weights.every((w) => !w) ? weights.map(() => 1) : weights;
  const sum = safe.reduce((a, b) => a + b, 0);
  const amounts = safe.map((w) => Math.round((total * w) / sum));
  const drift = total - amounts.reduce((a, b) => a + b, 0);
  if (amounts.length) amounts[amounts.length - 1] += drift;
  return amounts;
}

/** Builds a project's instalments from the studio's split template. */
function planFromTemplate(
  total: number,
  template: SplitTemplate[],
  firstEvent: string | null,
): PaymentSplit[] {
  const today = todayKey();
  const amounts = distribute(
    total,
    template.map((t) => t.percent),
  );
  return template.map((t, i) => {
    const due = resolveSplitDueDate(t, firstEvent);
    return {
      id: newId(),
      label: t.label,
      amount: amounts[i],
      // A "60 days before" advance on a booking made late is due now.
      dueDate: due && t.due === "before" && due < today ? today : due,
    };
  });
}

type SaveState = "idle" | "saving" | "saved" | "error";

export function ProjectPaymentsTab({
  projectId,
  totalValue,
  taxPercent: savedTax,
  visible: savedVisible,
  splits: savedSplits,
  received,
  payments,
  firstEventDate,
  template,
  paymentModes,
  projectOption,
  memberOptions,
  nextHref,
  invoicing,
}: {
  projectId: string;
  totalValue: number | null;
  taxPercent: number;
  visible: boolean;
  splits: PaymentSplit[];
  received: number;
  payments: StudioTransactionRecord[];
  firstEventDate: string | null;
  /** Studio's default instalments (Settings -> Payment & invoice). */
  template: SplitTemplate[];
  paymentModes: PaymentMode[];
  projectOption: Option[];
  memberOptions: Option[];
  nextHref: string;
  invoicing: Omit<
    React.ComponentProps<typeof ProjectInvoices>,
    | "projectId"
    | "splits"
    | "taxPercent"
    | "paymentModes"
    | "createFor"
    | "onCreateForHandled"
  >;
}) {
  const router = useRouter();
  const totalId = useId();
  const taxId = useId();
  const [amount, setAmount] = useState(
    totalValue != null ? String(totalValue) : "",
  );
  const [tax, setTax] = useState(savedTax ? String(savedTax) : "");
  const [splits, setSplits] = useState(savedSplits);
  const [visible, setVisible] = useState(savedVisible);
  const [editingPlan, setEditingPlan] = useState(false);
  const [receivingId, setReceivingId] = useState<string | null>(null);
  const [invoiceFor, setInvoiceFor] = useState<string | "custom" | null>(null);
  const clearInvoiceFor = useCallback(() => setInvoiceFor(null), []);
  const [state, setState] = useState<SaveState>("idle");

  const pending = useRef<ProjectPaymentsInput>({});
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const chain = useRef<Promise<boolean>>(Promise.resolve(true));

  useEffect(() => setVisible(savedVisible), [savedVisible]);

  const base = Number(amount) || 0;
  const taxRate = Math.min(100, Math.max(0, Number(tax) || 0));
  const grandTotal = Math.round(base * (1 + taxRate / 100));
  const balance = Math.max(0, grandTotal - received);
  const scheduled = splits.reduce((sum, split) => sum + split.amount, 0);
  const allocated = allocateSplits(splits, received, todayKey());

  function flush() {
    clearTimeout(timer.current);
    chain.current = chain.current.then(async () => {
      const json = pending.current;
      if (Object.keys(json).length === 0) return true;
      pending.current = {};
      setState("saving");
      try {
        const response = await apiClient.studio.projects[":id"].payments.$patch(
          { param: { id: projectId }, json },
        );
        if (!response.ok) {
          const { errorMessage } = await readApiResponse(response);
          pending.current = { ...json, ...pending.current };
          setState("error");
          toast.error(errorMessage ?? "Couldn't save payments.");
          return false;
        }
        setState("saved");
        return true;
      } catch {
        pending.current = { ...json, ...pending.current };
        setState("error");
        return false;
      }
    });
    return chain.current;
  }

  function queue(patch: ProjectPaymentsInput, delay = 700) {
    pending.current = { ...pending.current, ...patch };
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), delay);
  }

  // Save anything pending when leaving the tab.
  // biome-ignore lint/correctness/useExhaustiveDependencies: unmount only
  useEffect(
    () => () => {
      void flush();
    },
    [],
  );

  function commitSplits(next: PaymentSplit[]) {
    setSplits(next);
    queue(
      {
        splits: next.map((split) => ({
          ...split,
          label: split.label.trim() || "Instalment",
        })),
      },
      400,
    );
  }

  async function toggleVisible() {
    const next = !visible;
    setVisible(next);
    queue({ visible: next }, 0);
    const ok = await flush();
    if (!ok) setVisible(!next);
    else router.refresh();
  }

  /**
   * Keeps the plan in step with the total: creates it from the studio's
   * template the first time, and re-scales it while it still adds up to the
   * old total (i.e. nobody hand-edited the amounts).
   */
  function syncPlan(nextGrand: number) {
    if (nextGrand <= 0) return;
    if (splits.length === 0) {
      commitSplits(planFromTemplate(nextGrand, template, firstEventDate));
    } else if (scheduled === grandTotal && nextGrand !== grandTotal) {
      const amounts = distribute(
        nextGrand,
        splits.map((split) => split.amount),
      );
      commitSplits(
        splits.map((split, i) => ({ ...split, amount: amounts[i] })),
      );
    }
  }

  // A booked project arrives with its value but no plan: fill it in.
  // biome-ignore lint/correctness/useExhaustiveDependencies: first render only
  useEffect(() => {
    if (savedSplits.length === 0 && grandTotal > 0 && template.length) {
      commitSplits(planFromTemplate(grandTotal, template, firstEventDate));
    }
  }, []);

  function resetPlan() {
    if (grandTotal <= 0) {
      toast.error("Enter the package value first.");
      return;
    }
    commitSplits(planFromTemplate(grandTotal, template, firstEventDate));
    toast.success("Plan reset to your default split");
  }

  function addSplit() {
    commitSplits([
      ...splits,
      {
        id: newId(),
        label: `Instalment ${splits.length + 1}`,
        amount: Math.max(0, grandTotal - scheduled),
        dueDate: null,
      },
    ]);
  }

  const progress =
    grandTotal > 0 ? Math.min(100, (received / grandTotal) * 100) : 0;
  const templateSummary = template
    .map((t) => `${t.percent}% ${t.label.toLowerCase()}`)
    .join(", ");

  return (
    <StudioCard className="p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold text-slate-950">Payments</h2>
        <div className="flex items-center gap-2">
          <SaveIndicator state={state} />
          <Button asChild variant="ghost" size="sm">
            <Link href="/studio/finances">
              <ExternalLink />
              Finances
            </Link>
          </Button>
        </div>
      </div>

      {/* 1. Package value: the only thing to type. */}
      <div className="mt-5 grid gap-4 sm:grid-cols-[minmax(0,1fr)_120px_minmax(0,1.4fr)]">
        <div>
          <SmallLabel htmlFor={totalId}>Package value (₹)</SmallLabel>
          <Input
            id={totalId}
            inputMode="numeric"
            value={amount}
            onChange={(e) => {
              const value = e.target.value.replace(/\D/g, "").slice(0, 10);
              setAmount(value);
              queue({ totalValue: value ? Number(value) : null });
              syncPlan(Math.round((Number(value) || 0) * (1 + taxRate / 100)));
            }}
            placeholder="e.g. 1,50,000"
            className="mt-1.5 h-11 text-base font-semibold"
          />
        </div>
        <div>
          <SmallLabel htmlFor={taxId}>GST (%)</SmallLabel>
          <Input
            id={taxId}
            inputMode="decimal"
            value={tax}
            onChange={(e) => {
              const value = e.target.value
                .replace(/[^\d.]/g, "")
                .replace(/(\..*)\./g, "$1")
                .slice(0, 5);
              setTax(value);
              const rate = Math.min(100, Number(value) || 0);
              queue({ taxPercent: rate });
              syncPlan(Math.round(base * (1 + rate / 100)));
            }}
            placeholder="0"
            className="mt-1.5 h-11"
          />
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-2.5">
          <div className="flex items-baseline justify-between gap-2 text-sm">
            <span className="text-muted-foreground">
              Received{" "}
              <span className="font-semibold text-emerald-600 tabular-nums">
                {formatInr(received)}
              </span>
            </span>
            <span className="text-muted-foreground">
              of{" "}
              <span className="font-semibold text-slate-900 tabular-nums">
                {formatInr(grandTotal)}
              </span>
            </span>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-200">
            <div
              className="h-full rounded-full bg-emerald-500 transition-all"
              style={{ width: `${progress}%` }}
            />
          </div>
          <p
            className={cn(
              "mt-1.5 text-xs font-medium",
              balance > 0 ? "text-amber-700" : "text-emerald-700",
            )}
          >
            {grandTotal === 0
              ? "Enter the package value to start"
              : balance > 0
                ? `${formatInr(balance)} still to collect`
                : "Fully paid"}
          </p>
        </div>
      </div>

      {/* 2. Plan: filled in automatically, edited only when needed. */}
      <div className="mt-7 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">Payment plan</h3>
          <p className="text-xs text-muted-foreground">
            {editingPlan
              ? "Change names, amounts or dates. Saved as you type."
              : "Made from your default split. Tap “Received” when money comes in."}
          </p>
        </div>
        {splits.length > 0 &&
          (editingPlan ? (
            <div className="flex gap-2">
              <Button variant="ghost" size="sm" onClick={resetPlan}>
                <RefreshCw />
                Reset to default
              </Button>
              <Button variant="outline" size="sm" onClick={addSplit}>
                <Plus />
                Add
              </Button>
              <Button size="sm" onClick={() => setEditingPlan(false)}>
                <Check />
                Done
              </Button>
            </div>
          ) : (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setEditingPlan(true)}
            >
              <Pencil />
              Edit plan
            </Button>
          ))}
      </div>

      {splits.length === 0 ? (
        <p className="mt-3 rounded-xl border border-dashed border-slate-300 px-4 py-6 text-center text-sm text-muted-foreground">
          {grandTotal > 0 ? (
            <Button variant="outline" size="sm" onClick={resetPlan}>
              Create plan ({templateSummary})
            </Button>
          ) : (
            <>
              Enter the package value above and the plan fills in by itself
              {templateSummary ? ` (${templateSummary})` : ""}.
            </>
          )}
        </p>
      ) : editingPlan ? (
        <ul className="mt-3 space-y-2">
          {splits.map((split) => (
            <SplitEditor
              key={split.id}
              split={split}
              onChange={(patch) =>
                commitSplits(
                  splits.map((s) =>
                    s.id === split.id ? { ...s, ...patch } : s,
                  ),
                )
              }
              onDelete={() =>
                commitSplits(splits.filter((s) => s.id !== split.id))
              }
            />
          ))}
        </ul>
      ) : (
        <ul className="mt-3 divide-y divide-slate-100 rounded-xl border border-slate-200">
          {allocated.map((split) => {
            const remaining = split.amount - split.covered;
            return (
              <li key={split.id} className="px-4 py-3">
                <div className="flex flex-wrap items-center gap-3">
                  <span
                    className={cn(
                      "size-2 shrink-0 rounded-full bg-current",
                      STATUS_STYLES[split.status].className,
                    )}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-slate-900">
                      {split.label}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {split.dueDate
                        ? `Due ${formatDay(split.dueDate)}`
                        : "No due date"}
                      {" · "}
                      <span className={STATUS_STYLES[split.status].className}>
                        {split.status === "partial"
                          ? `${formatInr(split.covered)} paid`
                          : STATUS_STYLES[split.status].label}
                      </span>
                    </p>
                  </div>
                  <span className="text-sm font-semibold tabular-nums">
                    {formatInr(split.amount)}
                  </span>
                  {split.status !== "paid" && receivingId !== split.id && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setInvoiceFor(split.id)}
                    >
                      <FileText />
                      Invoice
                    </Button>
                  )}
                  {split.status !== "paid" && receivingId !== split.id && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="border-emerald-300 text-emerald-700 hover:bg-emerald-50"
                      onClick={() => setReceivingId(split.id)}
                    >
                      <Check />
                      Received
                    </Button>
                  )}
                </div>
                {receivingId === split.id && (
                  <QuickReceive
                    projectId={projectId}
                    label={split.label}
                    amount={remaining}
                    modes={paymentModes}
                    onClose={() => setReceivingId(null)}
                  />
                )}
              </li>
            );
          })}
        </ul>
      )}

      {splits.length > 0 && scheduled !== grandTotal && grandTotal > 0 && (
        <p className="mt-2 text-xs text-amber-700">
          The plan adds up to {formatInr(scheduled)},{" "}
          {scheduled < grandTotal
            ? `${formatInr(grandTotal - scheduled)} less`
            : `${formatInr(scheduled - grandTotal)} more`}{" "}
          than the total.{" "}
          <button
            type="button"
            className="font-medium underline"
            onClick={() => {
              const amounts = distribute(
                grandTotal,
                splits.map((split) => split.amount),
              );
              commitSplits(
                splits.map((split, i) => ({ ...split, amount: amounts[i] })),
              );
            }}
          >
            Fix it
          </button>
        </p>
      )}

      {/* 3. Invoices the client can pay by UPI. */}
      <div className="mt-7">
        <ProjectInvoices
          {...invoicing}
          projectId={projectId}
          splits={allocated.map(
            (split): InvoiceSplitOption => ({
              id: split.id,
              label: split.label,
              remaining: Math.max(0, split.amount - split.covered),
              dueDate: split.dueDate,
            }),
          )}
          taxPercent={taxRate}
          paymentModes={paymentModes}
          createFor={invoiceFor}
          onCreateForHandled={clearInvoiceFor}
        />
      </div>

      {/* 4. What actually came in. */}
      <div className="mt-7 flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-sm font-semibold text-slate-900">
          Received{payments.length ? ` (${payments.length})` : ""}
        </h3>
        <TransactionSheet
          kind="payment"
          modes={paymentModes}
          projects={projectOption}
          members={memberOptions}
          defaultProjectId={projectOption[0]?.id}
          trigger={
            <Button variant="ghost" size="sm">
              <Plus />
              Other payment
            </Button>
          }
        />
      </div>

      {payments.length === 0 ? (
        <p className="mt-1 text-sm text-muted-foreground">
          Nothing received yet.
        </p>
      ) : (
        <ul className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-200">
          {payments.map((row) => (
            <li
              key={row.id}
              className="flex items-center justify-between gap-3 px-4 py-2.5"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">
                  {row.description || "Payment received"}
                </p>
                <p className="text-xs text-muted-foreground">
                  {formatDay(row.date)} · {paymentModeLabels[row.mode]}
                </p>
              </div>
              <div className="flex items-center gap-1">
                <span className="text-sm font-semibold text-emerald-600 tabular-nums">
                  +{formatInr(row.amount)}
                </span>
                <DeleteTransactionButton id={row.id} />
              </div>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
        <label className="flex cursor-pointer items-center gap-2.5 text-sm text-slate-700">
          <button
            type="button"
            role="switch"
            aria-checked={visible}
            aria-label="Show payments on the client portal"
            onClick={toggleVisible}
            className={cn(
              "relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
              visible ? "bg-primary" : "bg-slate-300",
            )}
          >
            <span
              className={cn(
                "inline-block size-4 rounded-full bg-white shadow transition-transform",
                visible ? "translate-x-4.5" : "translate-x-0.5",
              )}
            />
          </button>
          {visible
            ? "Client can see amounts and the plan in their portal"
            : "Hidden from the client portal"}
        </label>
        <Button asChild>
          <Link href={nextHref as Route}>
            Next
            <ChevronRight />
          </Link>
        </Button>
      </div>
    </StudioCard>
  );
}

/** One-tap "money came in" for an instalment: amount is prefilled. */
function QuickReceive({
  projectId,
  label,
  amount: suggested,
  modes,
  onClose,
}: {
  projectId: string;
  label: string;
  amount: number;
  modes: PaymentMode[];
  onClose: () => void;
}) {
  const { run, isPending } = useStudioAction();
  const [amount, setAmount] = useState(String(suggested));
  const [mode, setMode] = useState<PaymentMode>(modes[0] ?? "upi");
  const [date, setDate] = useState(todayKey());

  async function save() {
    const value = Number(amount) || 0;
    if (value <= 0) {
      toast.error("Enter the amount received.");
      return;
    }
    const ok = await run(
      () =>
        apiClient.studio.finance.$post({
          json: {
            kind: "payment",
            projectId,
            memberId: null,
            category: null,
            mode,
            amount: value,
            date,
            description: label,
          },
        }),
      { success: `${formatInr(value)} recorded` },
    );
    if (ok) onClose();
  }

  return (
    <div className="mt-3 space-y-3 rounded-lg border border-emerald-200 bg-emerald-50/50 p-3">
      <div className="flex flex-wrap gap-1.5">
        {modes.map((value) => (
          <button
            key={value}
            type="button"
            onClick={() => setMode(value)}
            className={cn(
              "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
              mode === value
                ? "border-emerald-500 bg-white text-emerald-700"
                : "border-slate-200 bg-white/60 text-slate-600 hover:border-slate-300",
            )}
          >
            {paymentModeLabels[value]}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Input
          aria-label="Amount received"
          inputMode="numeric"
          value={amount}
          onChange={(e) =>
            setAmount(e.target.value.replace(/\D/g, "").slice(0, 10))
          }
          onKeyDown={(e) => e.key === "Enter" && void save()}
          className="h-9 w-32 bg-white text-right font-semibold"
          autoFocus
        />
        <Input
          aria-label="Date received"
          type="date"
          value={date}
          max={todayKey()}
          onChange={(e) => setDate(e.target.value || todayKey())}
          className="h-9 w-40 bg-white"
        />
        <div className="ml-auto flex gap-2">
          <Button size="sm" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            size="sm"
            className="bg-emerald-600 text-white hover:bg-emerald-700"
            onClick={save}
            disabled={isPending}
          >
            {isPending ? <Loader2 className="animate-spin" /> : <Check />}
            Save
          </Button>
        </div>
      </div>
    </div>
  );
}

function SplitEditor({
  split,
  onChange,
  onDelete,
}: {
  split: PaymentSplit;
  onChange: (patch: Partial<PaymentSplit>) => void;
  onDelete: () => void;
}) {
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_110px_140px_32px] items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-2">
      <Input
        aria-label="Instalment name"
        value={split.label}
        onChange={(e) => onChange({ label: e.target.value.slice(0, 120) })}
        className="h-9 bg-white"
      />
      <Input
        aria-label="Amount"
        inputMode="numeric"
        value={String(split.amount)}
        onChange={(e) =>
          onChange({
            amount: Number(e.target.value.replace(/\D/g, "").slice(0, 10)) || 0,
          })
        }
        className="h-9 bg-white text-right"
      />
      <Input
        aria-label="Due date"
        type="date"
        value={split.dueDate ?? ""}
        onChange={(e) => onChange({ dueDate: e.target.value || null })}
        className="h-9 bg-white"
      />
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={`Delete ${split.label}`}
        className="text-red-500 hover:bg-red-50 hover:text-red-600"
        onClick={onDelete}
      >
        <Trash2 />
      </Button>
    </li>
  );
}

function SmallLabel({
  htmlFor,
  children,
}: {
  htmlFor?: string;
  children: React.ReactNode;
}) {
  return (
    <label
      htmlFor={htmlFor}
      className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500"
    >
      {children}
    </label>
  );
}

function SaveIndicator({ state }: { state: SaveState }) {
  if (state === "saving") {
    return (
      <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Loader2 className="size-3.5 animate-spin" />
        Saving…
      </span>
    );
  }
  if (state === "saved") {
    return (
      <span className="flex items-center gap-1.5 text-xs text-emerald-600">
        <Check className="size-3.5" />
        Saved
      </span>
    );
  }
  if (state === "error") {
    return (
      <span className="flex items-center gap-1.5 text-xs text-red-600">
        <AlertCircle className="size-3.5" />
        Not saved
      </span>
    );
  }
  return null;
}
