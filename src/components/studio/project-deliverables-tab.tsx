"use client";

import {
  AlertCircle,
  Check,
  ChevronRight,
  Copy,
  GripVertical,
  Loader2,
  Plus,
  Trash2,
} from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { apiClient } from "@/lib/api-client";
import { readApiResponse } from "@/lib/api-response";
import { deliverableEditLabels, deliverableTypeLabels } from "@/lib/studio";
import { cn } from "@/lib/utils";
import {
  type DeliverableEdit,
  type DeliverableType,
  deliverableEditValues,
  deliverableTypeValues,
  type ProjectDeliverable,
} from "@/zod/schema/studio";
import { StudioCard } from "./studio-ui";

const QUANTITIES = [
  1, 2, 3, 4, 5, 10, 15, 20, 25, 50, 75, 100, 150, 200, 250, 300, 400, 500, 750,
  1000,
];

type Template = Omit<ProjectDeliverable, "id">;

/** One-click starting points. They add what's missing, never duplicate. */
const SUGGESTED_PACKAGES: { name: string; items: Template[] }[] = [
  {
    name: "Photo essentials",
    items: [
      { type: "candid_photos", quantity: null, edit: "edited" },
      { type: "traditional_photos", quantity: null, edit: "edited" },
      { type: "album", quantity: 1, edit: "edited" },
    ],
  },
  {
    name: "Photo + film",
    items: [
      { type: "candid_photos", quantity: null, edit: "edited" },
      { type: "traditional_photos", quantity: null, edit: "edited" },
      { type: "cinematic_film", quantity: 1, edit: "edited" },
      { type: "highlight_reel", quantity: 1, edit: "edited" },
    ],
  },
  {
    name: "Full coverage",
    items: [
      { type: "candid_photos", quantity: null, edit: "edited" },
      { type: "traditional_photos", quantity: null, edit: "edited" },
      { type: "cinematic_film", quantity: 1, edit: "edited" },
      { type: "teaser", quantity: 1, edit: "edited" },
      { type: "drone_footage", quantity: null, edit: "edited" },
      { type: "album", quantity: 2, edit: "edited" },
    ],
  },
  {
    name: "Raw handover",
    items: [
      { type: "candid_photos", quantity: null, edit: "unedited" },
      { type: "traditional_photos", quantity: null, edit: "unedited" },
      { type: "raw_footage", quantity: null, edit: "unedited" },
    ],
  },
];

function newId() {
  return crypto.randomUUID().slice(0, 18);
}

type SaveState = "idle" | "saving" | "saved" | "error";

const selectClass =
  "h-9 rounded-md border border-input bg-white px-2.5 text-sm text-slate-900 outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

export function ProjectDeliverablesTab({
  projectId,
  items: savedItems,
  packages: studioPackages = [],
  nextHref,
  children,
}: {
  projectId: string;
  items: ProjectDeliverable[];
  /** The studio's own packages (Settings -> Packages); built-ins otherwise. */
  packages?: { name: string; items: Template[] }[];
  nextHref: string;
  /** Extra cards under the list (e.g. the delivery page). */
  children?: React.ReactNode;
}) {
  const router = useRouter();
  const [items, setItems] = useState(savedItems);
  const [state, setState] = useState<SaveState>("idle");
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const dirty = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const chain = useRef<Promise<boolean>>(Promise.resolve(true));

  function save() {
    chain.current = chain.current.then(async () => {
      if (!dirty.current) return true;
      dirty.current = false;
      setState("saving");
      try {
        const response = await apiClient.studio.projects[
          ":id"
        ].deliverables.$put({
          param: { id: projectId },
          json: { items: itemsRef.current },
        });
        if (!response.ok) {
          const { errorMessage } = await readApiResponse(response);
          dirty.current = true;
          setState("error");
          toast.error(errorMessage ?? "Couldn't save deliverables.");
          return false;
        }
        setState("saved");
        return true;
      } catch {
        dirty.current = true;
        setState("error");
        return false;
      }
    });
    return chain.current;
  }

  function commit(next: ProjectDeliverable[]) {
    setItems(next);
    dirty.current = true;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void save(), 600);
  }

  // Save anything pending if the user leaves the tab mid-edit.
  // biome-ignore lint/correctness/useExhaustiveDependencies: unmount only
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      if (dirty.current) void save();
    },
    [],
  );

  async function done() {
    clearTimeout(timer.current);
    const ok = await save();
    if (ok) {
      toast.success("Deliverables saved");
      router.refresh();
    }
  }

  const update = (id: string, patch: Partial<ProjectDeliverable>) =>
    commit(
      items.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    );

  function add(template?: Template) {
    const used = new Set(items.map((item) => item.type));
    const type =
      template?.type ??
      deliverableTypeValues.find((value) => !used.has(value)) ??
      "candid_photos";
    commit([
      ...items,
      {
        id: newId(),
        type,
        quantity: template?.quantity ?? null,
        edit: template?.edit ?? "edited",
      },
    ]);
  }

  const packages =
    studioPackages.length > 0 ? studioPackages : SUGGESTED_PACKAGES;

  function applyPackage(pkg: { name: string; items: Template[] }) {
    const used = new Set(items.map((item) => item.type));
    const missing = pkg.items.filter((item) => !used.has(item.type));
    if (missing.length === 0) {
      toast.message(`Everything in “${pkg.name}” is already added.`);
      return;
    }
    commit([...items, ...missing.map((item) => ({ ...item, id: newId() }))]);
  }

  function move(from: number, to: number) {
    if (to < 0 || to >= items.length || from === to) return;
    const next = [...items];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    commit(next);
  }

  return (
    <div className="space-y-6">
      <StudioCard className="p-5 sm:p-6">
        <div className="flex items-center justify-between gap-4">
          <h2 className="font-semibold text-slate-950">
            Deliverables <span className="text-destructive">*</span>
          </h2>
          <div className="flex items-center gap-3">
            <SaveIndicator state={state} />
            <Button size="sm" onClick={done} disabled={state === "saving"}>
              <Check />
              Done
            </Button>
          </div>
        </div>

        <p className="mt-5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          {studioPackages.length > 0 ? "Your packages" : "Suggested packages"}
          <Link
            href="/studio/settings?tab=packages"
            className="ml-2 font-medium normal-case tracking-normal text-primary hover:underline"
          >
            Manage
          </Link>
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          {packages.map((pkg) => (
            <button
              key={pkg.name}
              type="button"
              onClick={() => applyPackage(pkg)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-left transition-colors hover:border-primary/40 hover:bg-primary/5"
            >
              <span className="block text-sm font-medium text-slate-900">
                {pkg.name}
              </span>
              <span className="block text-[11px] text-muted-foreground">
                {pkg.items.length} deliverables
              </span>
            </button>
          ))}
        </div>

        <ul className="mt-5 space-y-2">
          {items.length === 0 && (
            <li className="rounded-xl border border-dashed border-slate-300 px-4 py-8 text-center text-sm text-muted-foreground">
              Nothing added yet. Pick a package above or add deliverables one by
              one.
            </li>
          )}
          {items.map((item, index) => (
            <li
              key={item.id}
              draggable={dragIndex === index}
              onDragOver={(e) => {
                if (dragIndex === null) return;
                e.preventDefault();
                setOverIndex(index);
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (dragIndex !== null) move(dragIndex, index);
                setDragIndex(null);
                setOverIndex(null);
              }}
              onDragEnd={() => {
                setDragIndex(null);
                setOverIndex(null);
              }}
              className={cn(
                "flex flex-wrap items-center gap-2 rounded-xl border bg-white p-2.5 transition-colors sm:flex-nowrap",
                overIndex === index && dragIndex !== index
                  ? "border-primary bg-primary/5"
                  : "border-slate-200",
                dragIndex === index && "opacity-50",
              )}
            >
              <button
                type="button"
                aria-label={`Reorder ${deliverableTypeLabels[item.type]}. Use arrow keys to move.`}
                onMouseDown={() => setDragIndex(index)}
                onTouchStart={() => setDragIndex(index)}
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
                className="flex h-9 w-6 cursor-grab items-center justify-center rounded text-slate-400 hover:text-slate-600 active:cursor-grabbing"
              >
                <GripVertical className="size-4" />
              </button>

              <select
                aria-label="Deliverable"
                value={item.type}
                onChange={(e) =>
                  update(item.id, { type: e.target.value as DeliverableType })
                }
                className={cn(
                  selectClass,
                  "min-w-0 flex-1 sm:w-52 sm:flex-none",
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
                  update(item.id, {
                    quantity: e.target.value ? Number(e.target.value) : null,
                  })
                }
                className={cn(selectClass, "w-32")}
              >
                <option value="">Unlimited</option>
                {(item.quantity && !QUANTITIES.includes(item.quantity)
                  ? [...QUANTITIES, item.quantity].sort((a, b) => a - b)
                  : QUANTITIES
                ).map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>

              <select
                aria-label="Editing"
                value={item.edit}
                onChange={(e) =>
                  update(item.id, { edit: e.target.value as DeliverableEdit })
                }
                className={cn(selectClass, "w-32")}
              >
                {deliverableEditValues.map((value) => (
                  <option key={value} value={value}>
                    {deliverableEditLabels[value]}
                  </option>
                ))}
              </select>

              <div className="ml-auto flex items-center gap-0.5">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Duplicate"
                  onClick={() => {
                    const next = [...items];
                    next.splice(index + 1, 0, { ...item, id: newId() });
                    commit(next);
                  }}
                >
                  <Copy />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Remove ${deliverableTypeLabels[item.type]}`}
                  className="text-red-500 hover:bg-red-50 hover:text-red-600"
                  onClick={() =>
                    commit(items.filter((other) => other.id !== item.id))
                  }
                >
                  <Trash2 />
                </Button>
              </div>
            </li>
          ))}
        </ul>

        <Button
          variant="outline"
          size="sm"
          className="mt-3"
          onClick={() => add()}
        >
          <Plus />
          Add
        </Button>

        <div className="mt-6 flex justify-end">
          <Button asChild>
            <Link href={nextHref as Route}>
              Next
              <ChevronRight />
            </Link>
          </Button>
        </div>
      </StudioCard>

      {children}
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
