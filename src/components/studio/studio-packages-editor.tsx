"use client";

import {
  AlertCircle,
  Check,
  Globe,
  GripVertical,
  Loader2,
  Package,
  Pencil,
  Plus,
  Save,
  Trash2,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiClient } from "@/lib/api-client";
import { readApiResponse } from "@/lib/api-response";
import {
  deliverableEditLabels,
  deliverableTypeLabels,
  eventServiceLabels,
  formatInr,
} from "@/lib/studio";
import { cn } from "@/lib/utils";
import {
  type DeliverableEdit,
  type DeliverableType,
  deliverableEditValues,
  deliverableTypeValues,
  type EventService,
  eventServiceValues,
  type ProjectDeliverable,
  type StudioPackage,
} from "@/zod/schema/studio";

const QUANTITIES = [
  1, 2, 3, 4, 5, 10, 15, 20, 25, 50, 75, 100, 150, 200, 250, 300, 400, 500, 750,
  1000,
];

const selectClass =
  "h-9 rounded-md border border-input bg-white px-2.5 text-sm text-slate-900 outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

function newId() {
  return crypto.randomUUID().slice(0, 18);
}

export function StudioPackagesEditor({
  packages: savedPackages,
}: {
  packages: StudioPackage[];
}) {
  const router = useRouter();
  const [packages, setPackages] = useState(savedPackages);
  const [openId, setOpenId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const dirty = JSON.stringify(packages) !== JSON.stringify(savedPackages);

  const patch = (id: string, change: Partial<StudioPackage>) =>
    setPackages((current) =>
      current.map((p) => (p.id === id ? { ...p, ...change } : p)),
    );

  function addPackage() {
    const id = newId();
    setPackages((current) => [
      ...current,
      {
        id,
        name: `Package ${current.length + 1}`,
        deliverables: [
          {
            id: newId(),
            type: "candid_photos",
            quantity: null,
            edit: "edited",
          },
        ],
        services: [],
      },
    ]);
    setOpenId(id);
  }

  async function save() {
    const unnamed = packages.find((p) => !p.name.trim());
    if (unnamed) {
      toast.error("Give every package a name.");
      return;
    }
    setSaving(true);
    try {
      const response = await apiClient.studio.packages.$put({
        json: { packages },
      });
      const { errorMessage } = await readApiResponse(response);
      if (!response.ok) {
        toast.error(errorMessage ?? "Couldn't save packages.");
        return;
      }
      toast.success("Packages saved");
      setOpenId(null);
      router.refresh();
    } catch {
      toast.error("Network error. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="max-w-3xl space-y-3">
      <p className="text-sm text-muted-foreground">
        Group a set of deliverables and other services into a named package.
        Apply it in one click from a project&apos;s Deliverables tab instead of
        adding each item every time.
      </p>

      {packages.length === 0 && (
        <div className="flex flex-col items-center rounded-xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center">
          <Package className="size-6 text-slate-400" />
          <p className="mt-3 text-sm font-medium text-slate-900">
            No packages yet
          </p>
          <p className="mt-1 max-w-sm text-sm text-muted-foreground">
            Create the packages you usually sell, like “Wedding essentials” or
            “2 candid photographer setup”.
          </p>
        </div>
      )}

      {packages.map((pkg) =>
        openId === pkg.id ? (
          <PackageEditor
            key={pkg.id}
            pkg={pkg}
            onChange={(change) => patch(pkg.id, change)}
            onDone={() => setOpenId(null)}
            onDelete={() => {
              setPackages((current) => current.filter((p) => p.id !== pkg.id));
              setOpenId(null);
            }}
          />
        ) : (
          <div
            key={pkg.id}
            className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-xs"
          >
            <div className="min-w-0">
              <p className="flex items-center gap-2 truncate text-sm font-semibold text-slate-950">
                {pkg.name || "Untitled package"}
                {pkg.isPublic && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                    <Globe className="size-3" />
                    On profile
                  </span>
                )}
              </p>
              <p className="truncate text-xs text-muted-foreground">
                {typeof pkg.price === "number" && `${formatInr(pkg.price)} · `}
                {pkg.deliverables.length} deliverable
                {pkg.deliverables.length === 1 ? "" : "s"}
                {pkg.services.length > 0 &&
                  ` · ${pkg.services.map((s) => eventServiceLabels[s]).join(", ")}`}
              </p>
            </div>
            <div className="flex items-center gap-1">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setOpenId(pkg.id)}
              >
                <Pencil />
                Edit
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Delete ${pkg.name}`}
                className="text-red-500 hover:bg-red-50 hover:text-red-600"
                onClick={() =>
                  setPackages((current) =>
                    current.filter((p) => p.id !== pkg.id),
                  )
                }
              >
                <Trash2 />
              </Button>
            </div>
          </div>
        ),
      )}

      <div className="flex flex-wrap items-center gap-2 pt-1">
        <Button variant="outline" onClick={addPackage}>
          <Plus />
          New package
        </Button>
        <Button onClick={save} disabled={!dirty || saving}>
          {saving ? <Loader2 className="animate-spin" /> : <Save />}
          {dirty ? "Save packages" : "Saved"}
        </Button>
        {dirty && (
          <span className="flex items-center gap-1 text-xs text-amber-700">
            <AlertCircle className="size-3.5" />
            Unsaved changes
          </span>
        )}
      </div>
    </div>
  );
}

function PackageEditor({
  pkg,
  onChange,
  onDone,
  onDelete,
}: {
  pkg: StudioPackage;
  onChange: (change: Partial<StudioPackage>) => void;
  onDone: () => void;
  onDelete: () => void;
}) {
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const items = pkg.deliverables;

  const setItems = (deliverables: ProjectDeliverable[]) =>
    onChange({ deliverables });
  const updateItem = (id: string, change: Partial<ProjectDeliverable>) =>
    setItems(items.map((i) => (i.id === id ? { ...i, ...change } : i)));

  function move(from: number, to: number) {
    if (to < 0 || to >= items.length || from === to) return;
    const next = [...items];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    setItems(next);
  }

  function toggleService(service: EventService) {
    onChange({
      services: pkg.services.includes(service)
        ? pkg.services.filter((s) => s !== service)
        : [...pkg.services, service],
    });
  }

  return (
    <div className="space-y-4 rounded-xl border border-primary/30 bg-white p-4 shadow-sm">
      <div className="flex items-center gap-2">
        <Input
          aria-label="Package name"
          value={pkg.name}
          onChange={(e) => onChange({ name: e.target.value.slice(0, 80) })}
          placeholder="Package name"
          className="h-10 flex-1 font-medium"
        />
        <Button onClick={onDone}>
          <Check />
          Done
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Delete package"
          className="text-red-500 hover:bg-red-50 hover:text-red-600"
          onClick={onDelete}
        >
          <Trash2 />
        </Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-[180px_minmax(0,1fr)]">
        <div className="space-y-1">
          <label
            htmlFor={`${pkg.id}-price`}
            className="text-[11px] font-semibold uppercase tracking-wider text-slate-500"
          >
            Price (₹)
          </label>
          <Input
            id={`${pkg.id}-price`}
            inputMode="numeric"
            value={pkg.price ?? ""}
            onChange={(e) => {
              const digits = e.target.value.replace(/\D/g, "").slice(0, 9);
              onChange({ price: digits ? Number(digits) : null });
            }}
            placeholder="e.g. 85000"
            className="h-9"
          />
        </div>
        <div className="space-y-1">
          <label
            htmlFor={`${pkg.id}-description`}
            className="text-[11px] font-semibold uppercase tracking-wider text-slate-500"
          >
            Short description
          </label>
          <Input
            id={`${pkg.id}-description`}
            value={pkg.description ?? ""}
            onChange={(e) =>
              onChange({ description: e.target.value.slice(0, 300) || null })
            }
            placeholder="Who it's for, hours of coverage, travel…"
            className="h-9"
          />
        </div>
      </div>

      <button
        type="button"
        role="switch"
        aria-checked={pkg.isPublic === true}
        onClick={() => onChange({ isPublic: !pkg.isPublic })}
        className="flex w-full items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2 text-left"
      >
        <span>
          <span className="block text-sm font-medium">
            Show on my Photographers4U profile
          </span>
          <span className="block text-xs text-muted-foreground">
            Clients see the name, price and what&apos;s included.
            {pkg.price == null
              ? " Without a price it shows “Ask for price”."
              : ""}
          </span>
        </span>
        <span
          aria-hidden
          className={cn(
            "relative h-6 w-10 shrink-0 rounded-full transition-colors",
            pkg.isPublic ? "bg-emerald-500" : "bg-slate-300",
          )}
        >
          <span
            className={cn(
              "absolute top-0.5 left-0.5 size-5 rounded-full bg-white shadow-sm transition-transform",
              pkg.isPublic && "translate-x-4",
            )}
          />
        </span>
      </button>

      <div>
        <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          Deliverables
        </p>
        <ul className="mt-2 space-y-2">
          {items.map((item, index) => (
            <li
              key={item.id}
              draggable={dragIndex === index}
              onDragOver={(e) => {
                if (dragIndex !== null) e.preventDefault();
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (dragIndex !== null) move(dragIndex, index);
                setDragIndex(null);
              }}
              onDragEnd={() => setDragIndex(null)}
              className={cn(
                "flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 p-2 sm:flex-nowrap",
                dragIndex === index && "opacity-50",
              )}
            >
              <button
                type="button"
                aria-label="Reorder. Use arrow keys to move."
                onMouseDown={() => setDragIndex(index)}
                onMouseUp={() => setDragIndex(null)}
                onKeyDown={(e) => {
                  if (e.key === "ArrowUp") {
                    e.preventDefault();
                    move(index, index - 1);
                  }
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    move(index, index + 1);
                  }
                }}
                className="flex h-9 w-5 cursor-grab items-center justify-center text-slate-400 hover:text-slate-600"
              >
                <GripVertical className="size-4" />
              </button>
              <select
                aria-label="Deliverable"
                value={item.type}
                onChange={(e) =>
                  updateItem(item.id, {
                    type: e.target.value as DeliverableType,
                  })
                }
                className={cn(
                  selectClass,
                  "min-w-0 flex-1 sm:w-48 sm:flex-none",
                )}
              >
                {deliverableTypeValues.map((value) => (
                  <option key={value} value={value}>
                    {deliverableTypeLabels[value]}
                  </option>
                ))}
              </select>
              <select
                aria-label="Quantity"
                value={item.quantity ?? ""}
                onChange={(e) =>
                  updateItem(item.id, {
                    quantity: e.target.value ? Number(e.target.value) : null,
                  })
                }
                className={cn(selectClass, "w-28")}
              >
                <option value="">Unlimited</option>
                {QUANTITIES.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
              <select
                aria-label="Editing"
                value={item.edit}
                onChange={(e) =>
                  updateItem(item.id, {
                    edit: e.target.value as DeliverableEdit,
                  })
                }
                className={cn(selectClass, "w-28")}
              >
                {deliverableEditValues.map((value) => (
                  <option key={value} value={value}>
                    {deliverableEditLabels[value]}
                  </option>
                ))}
              </select>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Remove ${deliverableTypeLabels[item.type]}`}
                className="ml-auto text-red-500 hover:bg-red-50 hover:text-red-600"
                onClick={() =>
                  setItems(items.filter((other) => other.id !== item.id))
                }
              >
                <Trash2 />
              </Button>
            </li>
          ))}
        </ul>
        <Button
          variant="outline"
          size="sm"
          className="mt-2"
          onClick={() =>
            setItems([
              ...items,
              {
                id: newId(),
                type:
                  deliverableTypeValues.find(
                    (t) => !items.some((i) => i.type === t),
                  ) ?? "candid_photos",
                quantity: null,
                edit: "edited",
              },
            ])
          }
        >
          <Plus />
          Add deliverable
        </Button>
      </div>

      <div>
        <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          Other services included
        </p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {eventServiceValues.map((service) => {
            const on = pkg.services.includes(service);
            return (
              <button
                key={service}
                type="button"
                aria-pressed={on}
                onClick={() => toggleService(service)}
                className={cn(
                  "flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs transition-colors",
                  on
                    ? "border-primary/40 bg-primary/10 text-primary"
                    : "border-slate-200 text-slate-600 hover:border-slate-300",
                )}
              >
                {on && <Check className="size-3" />}
                {eventServiceLabels[service]}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
