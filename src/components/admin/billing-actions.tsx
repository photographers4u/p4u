"use client";

import { Gift, Pencil, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { apiClient } from "@/lib/api-client";
import { readApiResponse } from "@/lib/api-response";
import {
  type Entitlements,
  FREE_ENTITLEMENTS,
  formatPlanPrice,
  type PlanInterval,
} from "@/lib/plans";

export type AdminPlan = {
  id: string;
  name: string;
  description: string | null;
  pricePaise: number;
  interval: PlanInterval;
  trialDays: number;
  isActive: boolean;
  sortOrder: number;
  features: string[];
  entitlements: Entitlements;
};

type Draft = {
  name: string;
  description: string;
  priceRupees: string;
  interval: PlanInterval;
  trialDays: string;
  isActive: boolean;
  sortOrder: string;
  features: string;
  entitlements: Entitlements;
};

function toDraft(plan?: AdminPlan): Draft {
  return {
    name: plan?.name ?? "Pro",
    description: plan?.description ?? "",
    priceRupees: plan ? String(plan.pricePaise / 100) : "299",
    interval: plan?.interval ?? "month",
    trialDays: String(plan?.trialDays ?? 7),
    isActive: plan?.isActive ?? true,
    sortOrder: String(plan?.sortOrder ?? 0),
    features: (plan?.features ?? []).join("\n"),
    entitlements: plan?.entitlements ?? {
      ...FREE_ENTITLEMENTS,
      contactSheet: true,
      maxActiveSheets: 10,
      storageGb: 50,
      rawUploads: true,
      searchBoost: 0.5,
      verifiedBadge: true,
    },
  };
}

function Check({
  id,
  label,
  checked,
  onChange,
}: {
  id: string;
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label htmlFor={id} className="flex items-center gap-2 text-sm">
      <input
        id={id}
        type="checkbox"
        className="size-4 accent-primary"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      {label}
    </label>
  );
}

/** Create or edit a plan: price, trial and what it unlocks. */
export function PlanEditor({ plan }: { plan?: AdminPlan }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Draft>(() => toDraft(plan));
  const [saving, setSaving] = useState(false);
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    setDraft((d) => ({ ...d, [key]: value }));
  const setEnt = <K extends keyof Entitlements>(
    key: K,
    value: Entitlements[K],
  ) =>
    setDraft((d) => ({
      ...d,
      entitlements: { ...d.entitlements, [key]: value },
    }));
  const idp = plan?.id ?? "new";

  async function save() {
    setSaving(true);
    try {
      const json = {
        name: draft.name,
        description: draft.description.trim() || null,
        priceRupees: Number(draft.priceRupees),
        interval: draft.interval,
        trialDays: Number(draft.trialDays) || 0,
        isActive: draft.isActive,
        sortOrder: Number(draft.sortOrder) || 0,
        features: draft.features
          .split("\n")
          .map((line) => line.trim())
          .filter(Boolean),
        entitlements: draft.entitlements,
      };
      const response = plan
        ? await apiClient.admin.billing.plans[":id"].$put({
            param: { id: plan.id },
            json,
          })
        : await apiClient.admin.billing.plans.$post({ json });
      const { errorMessage } = await readApiResponse(response);
      if (!response.ok) {
        toast.error(errorMessage ?? "Couldn't save the plan.");
        return;
      }
      toast.success(plan ? "Plan updated" : "Plan created");
      setOpen(false);
      router.refresh();
    } catch {
      toast.error("Network error. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setDraft(toDraft(plan));
      }}
    >
      <DialogTrigger asChild>
        {plan ? (
          <Button variant="ghost" size="sm">
            <Pencil className="size-4" />
            Edit
          </Button>
        ) : (
          <Button>
            <Plus className="size-4" />
            New plan
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <div className="space-y-1">
          <DialogTitle>{plan ? `Edit ${plan.name}` : "New plan"}</DialogTitle>
          <DialogDescription>
            Studios pay by UPI Autopay through Cashfree. Changing the price only
            affects new subscribers; existing ones keep what they bought.
          </DialogDescription>
        </div>

        <div className="grid gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor={`${idp}-name`}>Name</Label>
              <Input
                id={`${idp}-name`}
                value={draft.name}
                onChange={(e) => set("name", e.target.value)}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={`${idp}-price`}>Price (₹)</Label>
              <div className="flex gap-2">
                <Input
                  id={`${idp}-price`}
                  inputMode="numeric"
                  value={draft.priceRupees}
                  onChange={(e) =>
                    set("priceRupees", e.target.value.replace(/\D/g, ""))
                  }
                />
                <Select
                  value={draft.interval}
                  onValueChange={(v) => set("interval", v as PlanInterval)}
                >
                  <SelectTrigger className="w-32" aria-label="Billing period">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="month">/ month</SelectItem>
                    <SelectItem value="year">/ year</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={`${idp}-trial`}>Free trial (days)</Label>
              <Input
                id={`${idp}-trial`}
                inputMode="numeric"
                value={draft.trialDays}
                onChange={(e) =>
                  set("trialDays", e.target.value.replace(/\D/g, ""))
                }
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={`${idp}-order`}>Order on the page</Label>
              <Input
                id={`${idp}-order`}
                inputMode="numeric"
                value={draft.sortOrder}
                onChange={(e) =>
                  set("sortOrder", e.target.value.replace(/\D/g, ""))
                }
              />
            </div>
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor={`${idp}-desc`}>Short description</Label>
            <Input
              id={`${idp}-desc`}
              value={draft.description}
              placeholder="For busy wedding studios"
              onChange={(e) => set("description", e.target.value)}
            />
          </div>

          <fieldset className="grid gap-3 rounded-lg border p-3">
            <legend className="px-1 text-sm font-medium">
              What it unlocks
            </legend>
            <Check
              id={`${idp}-cs`}
              label="Contact Sheet (client photo selection)"
              checked={draft.entitlements.contactSheet}
              onChange={(v) => setEnt("contactSheet", v)}
            />
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor={`${idp}-sheets`}>
                  Active Contact Sheets (0 = unlimited)
                </Label>
                <Input
                  id={`${idp}-sheets`}
                  inputMode="numeric"
                  value={String(draft.entitlements.maxActiveSheets)}
                  onChange={(e) =>
                    setEnt(
                      "maxActiveSheets",
                      Number(e.target.value.replace(/\D/g, "")) || 0,
                    )
                  }
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor={`${idp}-gb`}>Storage (GB)</Label>
                <Input
                  id={`${idp}-gb`}
                  inputMode="numeric"
                  value={String(draft.entitlements.storageGb)}
                  onChange={(e) =>
                    setEnt(
                      "storageGb",
                      Number(e.target.value.replace(/\D/g, "")) || 0,
                    )
                  }
                />
              </div>
            </div>
            <Check
              id={`${idp}-raw`}
              label="RAW uploads (.CR3, .NEF, .ARW…)"
              checked={draft.entitlements.rawUploads}
              onChange={(v) => setEnt("rawUploads", v)}
            />
            <Check
              id={`${idp}-badge`}
              label="Pro badge on the public profile"
              checked={draft.entitlements.verifiedBadge}
              onChange={(v) => setEnt("verifiedBadge", v)}
            />
            <div className="grid gap-1.5">
              <Label htmlFor={`${idp}-boost`}>
                Search boost: {Math.round(draft.entitlements.searchBoost * 100)}
                %
              </Label>
              <input
                id={`${idp}-boost`}
                type="range"
                min={0}
                max={100}
                step={10}
                className="accent-primary"
                value={Math.round(draft.entitlements.searchBoost * 100)}
                onChange={(e) =>
                  setEnt("searchBoost", Number(e.target.value) / 100)
                }
              />
            </div>
          </fieldset>

          <div className="grid gap-1.5">
            <Label htmlFor={`${idp}-features`}>
              Extra lines on the plan card (one per line)
            </Label>
            <Textarea
              id={`${idp}-features`}
              rows={3}
              value={draft.features}
              onChange={(e) => set("features", e.target.value)}
            />
          </div>

          <Check
            id={`${idp}-active`}
            label="On sale (shown to photographers)"
            checked={draft.isActive}
            onChange={(v) => set("isActive", v)}
          />
        </div>

        <div className="flex items-center justify-end gap-2 pt-2">
          <p className="mr-auto self-center text-sm text-muted-foreground">
            {Number(draft.priceRupees) > 0
              ? formatPlanPrice(Number(draft.priceRupees) * 100, draft.interval)
              : ""}
          </p>
          <Button onClick={() => void save()} disabled={saving}>
            {saving ? "Saving…" : "Save plan"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Give a studio a plan for free (partners, support, launch offers). */
export function CompDialog({ plans }: { plans: AdminPlan[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [owner, setOwner] = useState("");
  const [planId, setPlanId] = useState(plans[0]?.id ?? "");
  const [months, setMonths] = useState("3");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    try {
      const response = await apiClient.admin.billing.comps.$post({
        json: {
          owner,
          planId,
          months: Number(months) || 1,
          note: note.trim() || null,
        },
      });
      const { payload: data, errorMessage } = await readApiResponse<{
        studioName: string;
      }>(response);
      if (!response.ok) {
        toast.error(errorMessage ?? "Couldn't give the plan.");
        return;
      }
      toast.success(`Plan given to ${data?.studioName ?? "the studio"}`);
      setOpen(false);
      setOwner("");
      setNote("");
      router.refresh();
    } catch {
      toast.error("Network error. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" disabled={plans.length === 0}>
          <Gift className="size-4" />
          Give a plan free
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <div className="space-y-1">
          <DialogTitle>Give a plan for free</DialogTitle>
          <DialogDescription>
            No payment is taken. It ends on its own after the months you pick.
          </DialogDescription>
        </div>
        <div className="grid gap-4">
          <div className="grid gap-1.5">
            <Label htmlFor="comp-owner">
              Owner's WhatsApp number or profile link
            </Label>
            <Input
              id="comp-owner"
              value={owner}
              placeholder="98765 43210 or priya-photography"
              onChange={(e) => setOwner(e.target.value)}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="comp-plan">Plan</Label>
              <Select value={planId} onValueChange={setPlanId}>
                <SelectTrigger id="comp-plan">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {plans.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="comp-months">Months</Label>
              <Input
                id="comp-months"
                inputMode="numeric"
                value={months}
                onChange={(e) => setMonths(e.target.value.replace(/\D/g, ""))}
              />
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="comp-note">Note (only admins see it)</Label>
            <Input
              id="comp-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
        </div>
        <div className="flex items-center justify-end gap-2 pt-2">
          <Button
            onClick={() => void save()}
            disabled={saving || owner.trim().length < 3 || !planId}
          >
            {saving ? "Giving…" : "Give plan"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function EndCompButton({ id }: { id: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      variant="ghost"
      size="sm"
      disabled={busy}
      onClick={async () => {
        if (!window.confirm("End this free plan now?")) return;
        setBusy(true);
        try {
          const response = await apiClient.admin.billing.comps[":id"].$delete({
            param: { id },
          });
          if (!response.ok) toast.error("Couldn't end it.");
          else router.refresh();
        } finally {
          setBusy(false);
        }
      }}
    >
      End
    </Button>
  );
}

/**
 * Test (sandbox) / live switch for Cashfree. New checkouts use the chosen
 * keys; existing mandates keep theirs, and webhooks from both are accepted.
 */
export function PaymentModeSwitch({
  mode,
  available,
  keySource,
}: {
  mode: "test" | "live";
  available: { test: boolean; live: boolean };
  /** Where keys are read from, and why the last read failed. */
  keySource?: { project: string | null; lastError: string | null };
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<"test" | "live" | null>(null);

  async function pick(next: "test" | "live") {
    if (next === mode || busy) return;
    if (
      next === "live" &&
      !window.confirm(
        "Switch payments to LIVE? New checkouts will take real money by UPI Autopay.",
      )
    ) {
      return;
    }
    setBusy(next);
    try {
      const response = await apiClient.admin.billing.mode.$put({
        json: { mode: next },
      });
      const { errorMessage } = await readApiResponse(response);
      if (!response.ok) {
        toast.error(errorMessage ?? "Couldn't switch.");
        return;
      }
      toast.success(
        next === "live"
          ? "Payments are live"
          : "Payments in test mode (sandbox)",
      );
      router.refresh();
    } catch {
      toast.error("Network error. Please try again.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg border p-3">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-slate-950">Payment gateway</p>
        <p className="text-xs text-slate-500">
          Cashfree keys for new checkouts. Running subscriptions keep the keys
          they started with.
        </p>
        <p className="mt-1 text-xs text-slate-500">
          Keys: test {available.test ? "found" : "missing"} · live{" "}
          {available.live ? "found" : "missing"}
          {keySource?.project
            ? ` · Secret Manager project ${keySource.project}`
            : ""}
        </p>
        {keySource?.lastError && (!available.test || !available.live) ? (
          <p className="mt-1 text-xs text-red-600">
            Couldn't read keys: {keySource.lastError}
          </p>
        ) : null}
      </div>
      <div
        role="group"
        aria-label="Cashfree mode"
        className="inline-flex rounded-lg border bg-slate-50 p-0.5"
      >
        {(["test", "live"] as const).map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={mode === value}
            disabled={!available[value] || busy !== null}
            onClick={() => void pick(value)}
            className={
              mode === value
                ? value === "live"
                  ? "rounded-md bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white shadow-sm"
                  : "rounded-md bg-amber-500 px-3 py-1.5 text-sm font-medium text-white shadow-sm"
                : "rounded-md px-3 py-1.5 text-sm font-medium text-slate-600 hover:text-slate-950 disabled:opacity-40"
            }
          >
            {busy === value ? "Checking…" : value === "live" ? "Live" : "Test"}
          </button>
        ))}
      </div>
    </div>
  );
}
