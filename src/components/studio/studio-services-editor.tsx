"use client";

import {
  AlertCircle,
  Check,
  ExternalLink,
  Info,
  Loader2,
  Lock,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiClient } from "@/lib/api-client";
import { readApiResponse } from "@/lib/api-response";
import { cn } from "@/lib/utils";
import type { CustomService } from "@/zod/schema/studio";

type Speciality = { id: string; name: string };
type Category = { specialityId: string; startingPrice: number };
type State = "editable" | "no-listing" | "locked";

/** Prices are edited as text so the field can be empty. */
type CategoryDraft = { specialityId: string; price: string };
type ServiceDraft = Omit<CustomService, "startingPrice"> & { price: string };

function newId() {
  return crypto.randomUUID().slice(0, 18);
}

function toNumber(value: string) {
  const digits = value.replace(/\D/g, "");
  return digits ? Number(digits) : null;
}

const selectClass =
  "h-9 w-full rounded-md border border-input bg-white px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

export function StudioServicesEditor({
  state,
  publicSlug,
  specialities,
  categories: savedCategories,
  customServices: savedServices,
}: {
  state: State;
  publicSlug: string | null;
  specialities: Speciality[];
  categories: Category[];
  customServices: CustomService[];
}) {
  const router = useRouter();
  const editable = state === "editable";
  const initial = useMemo(
    () => ({
      categories: savedCategories.map((c) => ({
        specialityId: c.specialityId,
        price: String(c.startingPrice),
      })),
      services: savedServices.map(({ startingPrice, ...rest }) => ({
        ...rest,
        price: startingPrice === null ? "" : String(startingPrice),
      })),
    }),
    [savedCategories, savedServices],
  );
  const [categories, setCategories] = useState<CategoryDraft[]>(
    initial.categories,
  );
  const [services, setServices] = useState<ServiceDraft[]>(initial.services);
  const [filter, setFilter] = useState("");
  const [saving, setSaving] = useState(false);

  const nameById = new Map(specialities.map((s) => [s.id, s.name]));
  const selectedIds = new Set(categories.map((c) => c.specialityId));
  const dirty =
    JSON.stringify({ categories, services }) !== JSON.stringify(initial);

  /** Categories that visible custom services keep switched on. */
  const requiredBy = new Map<string, number>();
  for (const service of services) {
    if (service.showOnProfile) {
      requiredBy.set(
        service.specialityId,
        (requiredBy.get(service.specialityId) ?? 0) + 1,
      );
    }
  }

  function ensureCategory(specialityId: string, price: string) {
    setCategories((current) =>
      current.some((c) => c.specialityId === specialityId)
        ? current
        : [...current, { specialityId, price }],
    );
  }

  function toggleCategory(id: string) {
    if (!editable) return;
    if (selectedIds.has(id)) {
      const count = requiredBy.get(id);
      if (count) {
        toast.error(
          `${count} custom service${count === 1 ? " is" : "s are"} listed under ${nameById.get(id)}. Move ${count === 1 ? "it" : "them"} to another category or hide ${count === 1 ? "it" : "them"} first.`,
        );
        return;
      }
      setCategories((current) => current.filter((c) => c.specialityId !== id));
    } else {
      setCategories((current) => [...current, { specialityId: id, price: "" }]);
    }
  }

  function updateService(id: string, patch: Partial<ServiceDraft>) {
    const existing = services.find((s) => s.id === id);
    if (!existing) return;
    const next = { ...existing, ...patch };
    setServices((current) =>
      current.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    );
    // A visible service always keeps its category offered (mirrors the
    // server), so it shows up under that search filter.
    if (next.showOnProfile && editable) {
      ensureCategory(next.specialityId, next.price);
    }
  }

  function addService() {
    const fallback = categories[0]?.specialityId ?? specialities[0]?.id ?? "";
    setServices((current) => [
      ...current,
      {
        id: newId(),
        name: "",
        specialityId: fallback,
        price: "",
        showOnProfile: editable,
      },
    ]);
  }

  async function save() {
    const missingPrice = categories.find((c) => toNumber(c.price) === null);
    if (editable && missingPrice) {
      toast.error(
        `Add a starting price for ${nameById.get(missingPrice.specialityId)}.`,
      );
      return;
    }
    const unnamed = services.find((s) => !s.name.trim());
    if (unnamed) {
      toast.error("Give every custom service a name.");
      return;
    }

    setSaving(true);
    try {
      const response = await apiClient.studio.services.$put({
        json: {
          categories: editable
            ? categories.map((c) => ({
                specialityId: c.specialityId,
                startingPrice: toNumber(c.price) ?? 0,
              }))
            : [],
          customServices: services.map(({ price, ...rest }) => ({
            ...rest,
            name: rest.name.trim(),
            startingPrice: toNumber(price),
          })),
        },
      });
      const { errorMessage } = await readApiResponse(response);
      if (!response.ok) {
        toast.error(errorMessage ?? "Couldn't save your services.");
        return;
      }
      toast.success(
        editable
          ? "Services saved. Your profile and search listing are updated."
          : "Services saved",
      );
      router.refresh();
    } catch {
      toast.error("Network error. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  const q = filter.trim().toLowerCase();
  const visibleSpecialities = q
    ? specialities.filter((s) => s.name.toLowerCase().includes(q))
    : specialities;

  return (
    <div className="space-y-4">
      {state !== "editable" && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <Lock className="mt-0.5 size-4 shrink-0" />
          {state === "no-listing" ? (
            <p>
              You don&apos;t have a Photographers4U listing yet, so categories
              can&apos;t be set and custom services stay private to your studio.{" "}
              <Link
                href="/studio/profile/setup"
                className="font-medium underline-offset-4 hover:underline"
              >
                List your studio
              </Link>
            </p>
          ) : (
            <p>
              Your listing is still in onboarding or under review. Categories
              unlock once it&apos;s approved; until then they&apos;re the ones
              from your application.
            </p>
          )}
        </div>
      )}

      {/* Platform categories */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="font-semibold text-slate-950">
              Photographers4U categories
            </h3>
            <p className="mt-0.5 max-w-2xl text-sm text-muted-foreground">
              The categories clients filter by on Photographers4U. Pick every
              kind of shoot you take and set your starting price for each.
            </p>
          </div>
          {publicSlug && (
            <Button asChild variant="outline" size="sm">
              <a href={`/p/${publicSlug}`} target="_blank" rel="noreferrer">
                <ExternalLink />
                View profile
              </a>
            </Button>
          )}
        </div>

        <div className="relative mt-4 max-w-xs">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-slate-400" />
          <Input
            aria-label="Filter categories"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter categories…"
            className="h-9 pl-8"
          />
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          {visibleSpecialities.map((speciality) => {
            const on = selectedIds.has(speciality.id);
            const locked = on && requiredBy.has(speciality.id);
            return (
              <button
                key={speciality.id}
                type="button"
                onClick={() => toggleCategory(speciality.id)}
                disabled={!editable}
                aria-pressed={on}
                title={
                  locked
                    ? "Used by a custom service on your profile"
                    : undefined
                }
                className={cn(
                  "flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition-colors disabled:cursor-not-allowed",
                  on
                    ? "border-primary/40 bg-primary/10 text-primary"
                    : "border-slate-200 bg-white text-slate-700 hover:border-slate-300",
                  !editable && !on && "opacity-50",
                )}
              >
                {on && <Check className="size-3.5" />}
                {speciality.name}
                {locked && <Lock className="size-3" />}
              </button>
            );
          })}
        </div>

        {categories.length > 0 && (
          <div className="mt-5 overflow-hidden rounded-xl border border-slate-200">
            <div className="grid grid-cols-[minmax(0,1fr)_160px] gap-3 bg-slate-50 px-4 py-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <span>Category</span>
              <span>Starting price</span>
            </div>
            <ul className="divide-y divide-slate-100">
              {categories.map((category) => {
                const count = requiredBy.get(category.specialityId) ?? 0;
                return (
                  <li
                    key={category.specialityId}
                    className="grid grid-cols-[minmax(0,1fr)_160px] items-center gap-3 px-4 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-slate-900">
                        {nameById.get(category.specialityId) ?? "Unknown"}
                      </p>
                      {count > 0 && (
                        <p className="text-xs text-muted-foreground">
                          {count} custom service{count === 1 ? "" : "s"}
                        </p>
                      )}
                    </div>
                    <PriceInput
                      label={`Starting price for ${nameById.get(category.specialityId)}`}
                      value={category.price}
                      disabled={!editable}
                      onChange={(price) =>
                        setCategories((current) =>
                          current.map((c) =>
                            c.specialityId === category.specialityId
                              ? { ...c, price }
                              : c,
                          ),
                        )
                      }
                    />
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </section>

      {/* Custom services */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <h3 className="font-semibold text-slate-950">Your custom services</h3>
        <p className="mt-0.5 max-w-2xl text-sm text-muted-foreground">
          Name your own packages, like “Pre-wedding film” or “Jewellery
          catalogue”. Each one is listed under a category, so clients still find
          you through that filter.
        </p>

        {services.length === 0 ? (
          <p className="mt-4 rounded-lg border border-dashed border-slate-300 px-4 py-6 text-center text-sm text-muted-foreground">
            No custom services yet.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <div className="min-w-[640px]">
              <div className="grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_140px_110px_36px] gap-3 px-1 pb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <span>Service name</span>
                <span>Listed under</span>
                <span>Starting price</span>
                <span>On profile</span>
                <span />
              </div>
              <ul className="space-y-2">
                {services.map((service) => (
                  <li
                    key={service.id}
                    className="grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_140px_110px_36px] items-center gap-3"
                  >
                    <Input
                      aria-label="Service name"
                      value={service.name}
                      onChange={(e) =>
                        updateService(service.id, {
                          name: e.target.value.slice(0, 80),
                        })
                      }
                      placeholder="e.g. Pre-wedding film"
                      className="h-9"
                    />
                    <select
                      aria-label="Category"
                      value={service.specialityId}
                      onChange={(e) =>
                        updateService(service.id, {
                          specialityId: e.target.value,
                        })
                      }
                      className={selectClass}
                    >
                      {specialities.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                    <PriceInput
                      label={`Starting price for ${service.name || "service"}`}
                      value={service.price}
                      onChange={(price) => updateService(service.id, { price })}
                    />
                    <label
                      className={cn(
                        "flex items-center gap-2 text-sm",
                        !editable && "opacity-50",
                      )}
                    >
                      <input
                        type="checkbox"
                        checked={service.showOnProfile}
                        disabled={!editable}
                        onChange={(e) =>
                          updateService(service.id, {
                            showOnProfile: e.target.checked,
                          })
                        }
                        className="size-4 accent-[var(--primary)]"
                      />
                      {service.showOnProfile ? "Shown" : "Hidden"}
                    </label>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Delete ${service.name || "service"}`}
                      className="text-red-500 hover:bg-red-50 hover:text-red-600"
                      onClick={() =>
                        setServices((current) =>
                          current.filter((s) => s.id !== service.id),
                        )
                      }
                    >
                      <Trash2 />
                    </Button>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}

        <Button
          variant="outline"
          size="sm"
          className="mt-3"
          onClick={addService}
          disabled={specialities.length === 0}
        >
          <Plus />
          Add custom service
        </Button>

        <p className="mt-4 flex items-start gap-1.5 text-xs text-muted-foreground">
          <Info className="mt-0.5 size-3.5 shrink-0" />
          Showing a service on your profile also turns on its category, priced
          at your cheapest service in it, so you appear in that search filter.
        </p>
      </section>

      <div className="sticky bottom-4 z-10 flex items-center justify-end gap-3">
        {dirty && (
          <span className="flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs text-amber-700 shadow-sm ring-1 ring-amber-200">
            <AlertCircle className="size-3.5" />
            Unsaved changes
          </span>
        )}
        <Button
          size="lg"
          className="shadow-lg"
          onClick={save}
          disabled={!dirty || saving}
        >
          {saving && <Loader2 className="animate-spin" />}
          {saving ? "Saving…" : dirty ? "Save services" : "Saved"}
        </Button>
      </div>
    </div>
  );
}

function PriceInput({
  label,
  value,
  disabled,
  onChange,
}: {
  label: string;
  value: string;
  disabled?: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-sm text-slate-400">
        ₹
      </span>
      <Input
        aria-label={label}
        inputMode="numeric"
        value={value}
        disabled={disabled}
        onChange={(e) =>
          onChange(e.target.value.replace(/\D/g, "").slice(0, 9))
        }
        placeholder="0"
        className="h-9 pl-6"
      />
    </div>
  );
}
