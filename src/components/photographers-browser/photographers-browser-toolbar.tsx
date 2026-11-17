"use client";

import {
  ArrowUpDown,
  LoaderCircle,
  MapPin,
  RotateCcw,
  Search,
  X,
} from "lucide-react";
import { type FormEventHandler, useEffect, useRef, useState } from "react";
import { BrowserFilterDialog } from "@/components/browser/filter-dialog";
import { marketingFont } from "@/components/marketing/marketing-ui";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatPhotographerExperience } from "@/lib/photographer-presentation";
import {
  getPublicPhotographerExploreSortLabel,
  PUBLIC_PHOTOGRAPHER_EXPLORE_SORTS,
  type PublicPhotographerExploreFilters,
} from "@/lib/public-photographer-explore";
import { cn } from "@/lib/utils";
import type { SpecialityFilterOption } from "@/server/services/speciality";
import { CITIES } from "@/zod/helpers";
import { ActiveFilterChip } from "./active-filter-chip";
import { PhotographersBrowserFilterDialogContent } from "./photographers-browser-filter-dialog-content";
import type {
  PhotographersBrowserDialogFilters,
  SetPhotographersBrowserDialogFilters,
} from "./photographers-browser-types";

const ANY_CITY_VALUE = "__any__";

type Location = PublicPhotographerExploreFilters["location"];

export function PhotographersBrowserToolbar({
  appliedFilters,
  availableSpecialities,
  dialogFilterCount,
  dialogFilters,
  isDialogOpen,
  isInteractionDisabled,
  isRefreshing,
  onClearQuery,
  onClearSpecialities,
  onDialogApply,
  onDialogOpen,
  onDialogOpenChange,
  onLocationChange,
  onQuickToggleSpeciality,
  onSearchInputChange,
  onSearchSubmit,
  onSortChange,
  onToggleSpeciality,
  searchInput,
  setDialogFilters,
  specialityLabelMap,
}: {
  appliedFilters: PublicPhotographerExploreFilters;
  availableSpecialities: SpecialityFilterOption[];
  dialogFilterCount: number;
  dialogFilters: PhotographersBrowserDialogFilters;
  isDialogOpen: boolean;
  isInteractionDisabled: boolean;
  isRefreshing: boolean;
  onClearQuery: () => void;
  onClearSpecialities: () => void;
  onDialogApply: () => void;
  onDialogOpen: () => void;
  onDialogOpenChange: (open: boolean) => void;
  onLocationChange: (location: Location) => void;
  onQuickToggleSpeciality: (specialitySlug: string) => void;
  onSearchInputChange: (value: string) => void;
  onSearchSubmit: FormEventHandler<HTMLFormElement>;
  onSortChange: (value: PublicPhotographerExploreFilters["sort"]) => void;
  onToggleSpeciality: (specialitySlug: string) => void;
  searchInput: string;
  setDialogFilters: SetPhotographersBrowserDialogFilters;
  specialityLabelMap: Map<string, string>;
}) {
  const sentinelRef = useRef<HTMLDivElement>(null);
  const [isStuck, setIsStuck] = useState(false);

  // The sentinel sits right above the sticky bar; once it scrolls under the
  // navbar the bar is pinned, so we give it an elevated, compact treatment.
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel) return;

    const observer = new IntersectionObserver(
      ([entry]) => setIsStuck(!entry.isIntersecting),
      { rootMargin: "-81px 0px 0px 0px", threshold: 0 },
    );
    observer.observe(sentinel);

    return () => observer.disconnect();
  }, []);

  const hasSpecialities = appliedFilters.specialities.length > 0;

  return (
    <>
      <div ref={sentinelRef} aria-hidden className="h-px -mb-6" />

      <div
        className={cn(
          // The background, border and shadow live on a full-viewport-width
          // ::before layer so the pinned bar spans edge to edge like the
          // navbar, instead of stopping at the content column.
          marketingFont,
          "sticky top-20 z-40 -mx-4 px-4 py-3 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8",
          "before:pointer-events-none before:absolute before:inset-y-0 before:left-1/2 before:-z-10 before:w-screen before:-translate-x-1/2 before:border-b before:border-transparent before:bg-white before:transition-[box-shadow,border-color,background-color] before:duration-200 max-md:before:bg-neutral-50",
          isStuck &&
            "before:border-slate-200 before:bg-white/95 before:shadow-[0_8px_24px_-18px_rgba(15,23,42,0.35)] before:backdrop-blur-md max-md:before:bg-white/95",
        )}
      >
        <form
          onSubmit={onSearchSubmit}
          className={cn(
            "mx-auto flex w-full max-w-4xl items-center rounded-full border border-slate-200 bg-white p-1.5 sm:p-2 shadow-[0_6px_24px_-10px_rgba(15,23,42,0.25)] transition-[box-shadow,border-color] focus-within:border-slate-300 focus-within:shadow-[0_10px_32px_-12px_rgba(15,23,42,0.35)]",
          )}
        >
          <label
            className={cn(
              "group relative flex min-w-0 flex-1 cursor-text items-center gap-3 rounded-full px-4 transition-colors hover:bg-slate-50 focus-within:bg-slate-50 sm:px-6",
              isStuck ? "py-1.5" : "py-2 sm:py-3",
            )}
          >
            <Search className="size-4 shrink-0 text-slate-500 sm:hidden" />
            <span className="flex min-w-0 flex-1 flex-col">
              <span
                className={cn(
                  "hidden font-semibold text-slate-900 sm:block",
                  isStuck ? "sm:hidden" : "text-sm",
                )}
              >
                Photographer
              </span>
              <input
                type="text"
                inputMode="search"
                enterKeyHint="search"
                autoComplete="off"
                value={searchInput}
                onChange={(event) => onSearchInputChange(event.target.value)}
                placeholder="Search by photographer or studio name"
                aria-label="Search by photographer or studio name"
                disabled={isInteractionDisabled}
                className={cn(
                  "w-full min-w-0 truncate bg-transparent py-1 text-sm text-slate-900 outline-none placeholder:text-slate-500 disabled:cursor-not-allowed sm:py-0",
                  !isStuck && "sm:text-base",
                )}
              />
            </span>
            {searchInput ? (
              <button
                type="button"
                onClick={onClearQuery}
                aria-label="Clear search"
                className="flex size-6 shrink-0 items-center justify-center rounded-full bg-slate-200 text-slate-600 transition hover:bg-slate-300"
              >
                <X className="size-3.5" />
              </button>
            ) : null}
          </label>

          <span
            aria-hidden
            className="hidden h-10 w-px bg-slate-200 sm:block"
          />

          <div className="hidden w-60 shrink-0 sm:block">
            <Select
              value={appliedFilters.location ?? ANY_CITY_VALUE}
              onValueChange={(value) =>
                onLocationChange(
                  value === ANY_CITY_VALUE ? null : (value as Location),
                )
              }
              disabled={isInteractionDisabled}
            >
              <SelectTrigger
                aria-label="City"
                className={cn(
                  "h-auto! w-full rounded-full! border-0 bg-transparent px-6 text-left shadow-none hover:bg-slate-50 focus-visible:ring-0 data-[state=open]:bg-slate-50 data-[state=open]:ring-0",
                  isStuck ? "py-1.5" : "py-3",
                )}
              >
                <span className="flex min-w-0 flex-col items-start">
                  <span
                    className={cn(
                      "font-semibold text-slate-900",
                      isStuck ? "hidden" : "text-sm",
                    )}
                  >
                    Where
                  </span>
                  <span
                    className={cn(
                      "flex items-center gap-1.5 text-sm text-slate-600",
                      !isStuck && "text-base",
                    )}
                  >
                    {isStuck ? (
                      <MapPin className="size-3.5 text-slate-500" />
                    ) : null}
                    <SelectValue />
                  </span>
                </span>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ANY_CITY_VALUE}>Any city</SelectItem>
                {CITIES.map((city) => (
                  <SelectItem key={city} value={city}>
                    {city}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <button
            type="submit"
            disabled={isInteractionDisabled}
            aria-label="Search"
            className={cn(
              "flex shrink-0 items-center justify-center gap-2 rounded-full bg-primary font-medium text-primary-foreground transition hover:bg-primary/90 focus-visible:ring-4 focus-visible:ring-primary/25 focus-visible:outline-none disabled:opacity-70",
              isStuck
                ? "size-10 lg:w-auto lg:px-4"
                : "size-12 sm:size-14 lg:w-auto lg:px-8",
            )}
          >
            {isRefreshing ? (
              <LoaderCircle className="size-4 animate-spin" />
            ) : (
              <Search
                className={isStuck ? "size-4" : "size-5"}
                strokeWidth={2.5}
              />
            )}
            <span
              className={cn(
                "hidden lg:inline",
                isStuck ? "text-sm" : "text-base",
              )}
            >
              Search
            </span>
          </button>
        </form>

        <div
          className={cn(
            "flex items-center gap-2 transition-[margin] duration-200",
            isStuck ? "mt-3" : "mt-6 sm:mt-8",
          )}
        >
          <div className="relative min-w-0 flex-1">
            <div className="flex items-center gap-2 overflow-x-auto scrollbar-none pr-6 [mask-image:linear-gradient(to_right,black_calc(100%_-_2rem),transparent)]">
              <CategoryChip
                active={!hasSpecialities}
                disabled={isInteractionDisabled}
                onClick={onClearSpecialities}
              >
                All
              </CategoryChip>
              {availableSpecialities.map((speciality) => (
                <CategoryChip
                  key={speciality.slug}
                  active={appliedFilters.specialities.includes(speciality.slug)}
                  disabled={isInteractionDisabled}
                  onClick={() => onQuickToggleSpeciality(speciality.slug)}
                >
                  {speciality.name}
                </CategoryChip>
              ))}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2 border-l border-slate-200 pl-2">
            <Select
              value={appliedFilters.sort}
              onValueChange={(value) =>
                onSortChange(value as PublicPhotographerExploreFilters["sort"])
              }
              disabled={isInteractionDisabled}
            >
              <SelectTrigger
                aria-label="Sort photographers"
                className="h-9! rounded-full! border-slate-300 bg-white px-3 shadow-none"
              >
                <ArrowUpDown className="size-4 text-slate-500" />
                <span className="max-sm:hidden">
                  <SelectValue />
                </span>
              </SelectTrigger>
              <SelectContent align="end">
                {PUBLIC_PHOTOGRAPHER_EXPLORE_SORTS.map((sort) => (
                  <SelectItem key={sort} value={sort}>
                    {getPublicPhotographerExploreSortLabel(sort)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <BrowserFilterDialog
              open={isDialogOpen}
              onOpenChange={onDialogOpenChange}
              onOpen={onDialogOpen}
              onApply={onDialogApply}
              activeCount={dialogFilterCount}
              title="Refine photographers"
              description="Choose experience, city, and specialties to zero in on the exact kind of photographer you want to review."
              triggerLabel="Filters"
              applyLabel="Show matching photographers"
              triggerClassName="h-9 rounded-full border border-slate-300 bg-white px-3 text-sm text-slate-800 hover:bg-slate-50"
            >
              <PhotographersBrowserFilterDialogContent
                availableSpecialities={availableSpecialities}
                dialogFilters={dialogFilters}
                setDialogFilters={setDialogFilters}
                specialityLabelMap={specialityLabelMap}
                toggleSpeciality={onToggleSpeciality}
              />
            </BrowserFilterDialog>
          </div>
        </div>
      </div>
    </>
  );
}

function CategoryChip({
  active,
  children,
  disabled,
  onClick,
}: {
  active: boolean;
  children: React.ReactNode;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active}
      className={cn(
        "h-9 shrink-0 rounded-full border px-4 text-sm font-medium whitespace-nowrap transition-colors disabled:opacity-60",
        active
          ? "border-slate-900 bg-slate-900 text-white"
          : "border-slate-200 bg-white text-slate-700 hover:border-slate-400 hover:text-slate-900",
      )}
    >
      {children}
    </button>
  );
}

export function PhotographersBrowserSummary({
  appliedFilters,
  hasActiveFilters,
  isInteractionDisabled,
  isRefreshing,
  onClearExperience,
  onClearQuery,
  onLocationChange,
  onResetAllFilters,
  totalCount,
}: {
  appliedFilters: PublicPhotographerExploreFilters;
  hasActiveFilters: boolean;
  isInteractionDisabled: boolean;
  isRefreshing: boolean;
  onClearExperience: () => void;
  onClearQuery: () => void;
  onLocationChange: (location: Location) => void;
  onResetAllFilters: () => void;
  totalCount: number;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-slate-600">
      <p aria-live="polite">
        <span className="font-semibold text-slate-900">
          {totalCount.toLocaleString("en-IN")}
        </span>{" "}
        photographer{totalCount === 1 ? "" : "s"}
        {appliedFilters.location ? ` in ${appliedFilters.location}` : ""}
        {isRefreshing ? (
          <LoaderCircle className="ml-2 inline size-3.5 animate-spin text-slate-400" />
        ) : null}
      </p>

      {appliedFilters.query ? (
        <ActiveFilterChip
          label={`“${appliedFilters.query}”`}
          onRemove={onClearQuery}
        />
      ) : null}
      {appliedFilters.location ? (
        <ActiveFilterChip
          label={appliedFilters.location}
          onRemove={() => onLocationChange(null)}
        />
      ) : null}
      {appliedFilters.experience ? (
        <ActiveFilterChip
          label={formatPhotographerExperience(appliedFilters.experience)}
          onRemove={onClearExperience}
        />
      ) : null}

      {hasActiveFilters ? (
        <button
          type="button"
          onClick={onResetAllFilters}
          disabled={isInteractionDisabled}
          className="inline-flex items-center gap-1 text-sm font-medium text-slate-700 underline-offset-4 hover:text-slate-950 hover:underline disabled:opacity-60"
        >
          <RotateCcw className="size-3.5" />
          Clear all
        </button>
      ) : null}
    </div>
  );
}
