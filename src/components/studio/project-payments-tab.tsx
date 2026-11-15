"use client";

import {
  AlertCircle,
  Check,
  ChevronRight,
  ExternalLink,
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
import { useEffect, useId, useRef, useState } from "react";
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

function _addDays(key: string, days: number) {
  const date = new Date(`${key}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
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
  const [editingId, setEditingId] = useState<string | null>(null);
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

  function refreshSplits() {
    if (grandTotal <= 0) {
      toast.error("Enter the total amount first.");
      return;
    }
    if (splits.length === 0) {
      commitSplits(planFromTemplate(grandTotal, template, firstEventDate));
      return;
    }
    const amounts = distribute(
      grandTotal,
      splits.map((split) => split.amount),
    );
    commitSplits(splits.map((split, i) => ({ ...split, amount: amounts[i] })));
    toast.success("Splits updated to match the total");
  }

  function addSplit() {
    const id = newId();
    commitSplits([
      ...splits,
      {
        id,
        label: `Instalment ${splits.length + 1}`,
        amount: Math.max(0, grandTotal - scheduled),
        dueDate: null,
      },
    ]);
    setEditingId(id);
  }

  async function done() {
    setEditingId(null);
    const ok = await flush();
    if (ok) {
      toast.success("Payments saved");
      router.refresh();
    }
  }

  return (
    <StudioCard className="p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold text-slate-950">
          Payments <span className="text-destructive">*</span>
        </h2>
        <div className="flex items-center gap-2">
          <SaveIndicator state={state} />
          <Button asChild variant="outline" size="sm">
            <Link href="/studio/finances">
              <ExternalLink />
              View in Finances
            </Link>
          </Button>
          <Button size="sm" onClick={done} disabled={state === "saving"}>
            <Check />
            Done
          </Button>
        </div>
      </div>

      <div className="mt-5 flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3">
        <button
          type="button"
          role="switch"
          aria-checked={visible}
          aria-label="Show payments on the client portal"
          onClick={toggleVisible}
          className={cn(
            "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
            visible ? "bg-primary" : "bg-slate-300",
          )}
        >
          <span
            className={cn(
              "inline-block size-5 rounded-full bg-white shadow transition-transform",
              visible ? "translate-x-5.5" : "translate-x-0.5",
            )}
          />
        </button>
        <div className="min-w-0">
          <p className="text-sm font-medium text-slate-900">Show payments</p>
          <p className="text-xs text-muted-foreground">
            {visible
              ? "Amounts and the payment schedule are visible to the client in their portal."
              : "Hidden. The client won't see amounts or the payment plan."}
          </p>
        </div>
      </div>

      <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <SmallLabel htmlFor={totalId}>Total amount (₹)</SmallLabel>
          <Input
            id={totalId}
            inputMode="numeric"
            value={amount}
            onChange={(e) => {
              const value = e.target.value.replace(/\D/g, "").slice(0, 10);
              setAmount(value);
              queue({ totalValue: value ? Number(value) : null });
            }}
            placeholder="e.g. 100000"
            className="mt-1.5 h-10"
          />
        </div>
        <div>
          <SmallLabel htmlFor={taxId}>Tax (%)</SmallLabel>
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
            }}
            placeholder="0"
            className="mt-1.5 h-10"
          />
        </div>
        <ReadOnlyBox label="Total incl. tax" value={formatInr(grandTotal)} />
        <ReadOnlyBox
          label="Balance due"
          value={formatInr(balance)}
          className={
            balance > 0
              ? "border-amber-200 bg-amber-50 text-amber-800"
              : "border-emerald-200 bg-emerald-50 text-emerald-700"
          }
        />
      </div>

      {/* Payment split */}
      <div className="mt-8 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            Payment split
          </h3>
          <p className="text-xs text-muted-foreground">
            Your payment plan, shown to the client in their portal. Statuses
            update from the payments you record.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={addSplit}>
            <Plus />
            Add split
          </Button>
          <Button variant="outline" size="sm" onClick={refreshSplits}>
            <RefreshCw />
            {splits.length ? "Refresh splits" : "Create splits"}
          </Button>
        </div>
      </div>

      {splits.length === 0 ? (
        <p className="mt-4 rounded-xl border border-dashed border-slate-300 px-4 py-6 text-center text-sm text-muted-foreground">
          No payment plan yet. Create splits for a 30% advance, 60% on the event
          day and the rest before delivery.
        </p>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <div className="min-w-[560px]">
            <div className="grid grid-cols-[minmax(0,1fr)_110px_110px_90px_64px] gap-3 px-4 pb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <span>Label</span>
              <span className="text-right">Amount ₹</span>
              <span>Due date</span>
              <span>Status</span>
              <span />
            </div>
            <ul className="space-y-2">
              {allocated.map((split) =>
                editingId === split.id ? (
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
                    onClose={() => setEditingId(null)}
                  />
                ) : (
                  <li
                    key={split.id}
                    className="grid grid-cols-[minmax(0,1fr)_110px_110px_90px_64px] items-center gap-3 rounded-lg border border-slate-200 border-l-4 border-l-primary/60 bg-white px-4 py-2.5"
                  >
                    <span className="flex min-w-0 items-center gap-2 text-sm font-medium text-slate-900">
                      <span
                        className={cn(
                          "size-1.5 shrink-0 rounded-full bg-current",
                          STATUS_STYLES[split.status].className,
                        )}
                      />
                      <span className="truncate">{split.label}</span>
                    </span>
                    <span className="text-right text-sm font-semibold tabular-nums">
                      {formatInr(split.amount)}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {split.dueDate ? formatDay(split.dueDate) : "—"}
                    </span>
                    <span
                      className={cn(
                        "text-xs font-medium",
                        STATUS_STYLES[split.status].className,
                      )}
                    >
                      {STATUS_STYLES[split.status].label}
                    </span>
                    <span className="flex justify-end gap-0.5">
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Edit ${split.label}`}
                        onClick={() => setEditingId(split.id)}
                      >
                        <Pencil />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Delete ${split.label}`}
                        className="text-red-500 hover:bg-red-50 hover:text-red-600"
                        onClick={() =>
                          commitSplits(splits.filter((s) => s.id !== split.id))
                        }
                      >
                        <Trash2 />
                      </Button>
                    </span>
                  </li>
                ),
              )}
            </ul>
          </div>
        </div>
      )}

      {splits.length > 0 && scheduled !== grandTotal && grandTotal > 0 && (
        <p className="mt-2 text-xs text-amber-700">
          Splits add up to {formatInr(scheduled)},{" "}
          {scheduled < grandTotal
            ? `${formatInr(grandTotal - scheduled)} less`
            : `${formatInr(scheduled - grandTotal)} more`}{" "}
          than the total. Refresh splits to match.
        </p>
      )}

      {/* Payment records */}
      <div className="mt-8 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            Payment records
          </h3>
          <p className="text-xs text-muted-foreground">
            Actual payments received, logged manually.
          </p>
        </div>
        <TransactionSheet
          kind="payment"
          modes={paymentModes}
          projects={projectOption}
          members={memberOptions}
          defaultProjectId={projectOption[0]?.id}
          trigger={
            <Button size="sm">
              <Plus />
              Record payment
            </Button>
          }
        />
      </div>

      {payments.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">
          No payments recorded yet. Click Record payment to log money received.
        </p>
      ) : (
        <ul className="mt-3 divide-y divide-slate-100 rounded-xl border border-slate-200">
          {payments.map((row) => (
            <li
              key={row.id}
              className="flex items-center justify-between gap-3 px-4 py-3"
            >
              <div className="min-w-0">
                <p className="text-sm font-medium">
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

      <div className="mt-6 flex flex-wrap items-center justify-end gap-x-5 gap-y-1 text-sm">
        <span className="text-muted-foreground">
          Total scheduled:{" "}
          <span className="font-semibold text-slate-900 tabular-nums">
            {formatInr(scheduled)}
          </span>
        </span>
        <span className="text-muted-foreground">
          Received:{" "}
          <span className="font-semibold text-emerald-600 tabular-nums">
            {formatInr(received)}
          </span>
        </span>
      </div>

      <div className="mt-4 flex justify-end">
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

function SplitEditor({
  split,
  onChange,
  onClose,
}: {
  split: PaymentSplit;
  onChange: (patch: Partial<PaymentSplit>) => void;
  onClose: () => void;
}) {
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_110px_130px_auto] items-center gap-3 rounded-lg border border-primary/40 bg-primary/5 px-3 py-2">
      <Input
        aria-label="Split label"
        value={split.label}
        onChange={(e) => onChange({ label: e.target.value.slice(0, 120) })}
        onKeyDown={(e) => e.key === "Enter" && onClose()}
        className="h-9 bg-white"
        autoFocus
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
        onKeyDown={(e) => e.key === "Enter" && onClose()}
        className="h-9 bg-white text-right"
      />
      <Input
        aria-label="Due date"
        type="date"
        value={split.dueDate ?? ""}
        onChange={(e) => onChange({ dueDate: e.target.value || null })}
        className="h-9 bg-white"
      />
      <Button size="sm" variant="outline" onClick={onClose}>
        <Check />
        Done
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

function ReadOnlyBox({
  label,
  value,
  className,
}: {
  label: string;
  value: string;
  className?: string;
}) {
  return (
    <div>
      <SmallLabel>{label}</SmallLabel>
      <div
        className={cn(
          "mt-1.5 flex h-10 items-center rounded-md border border-slate-200 bg-slate-50 px-3 text-sm font-medium text-slate-700 tabular-nums",
          className,
        )}
      >
        {value}
      </div>
    </div>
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
