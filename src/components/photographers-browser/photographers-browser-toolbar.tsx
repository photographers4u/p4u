"use client";

import {
  ArrowUpDown,
  BadgeCheck,
  Handshake,
  LoaderCircle,
  LocateFixed,
  MapPin,
  RotateCcw,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import {
  type FormEventHandler,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { BrowserFilterDialog } from "@/components/browser/filter-dialog";
import { marketingFont } from "@/components/marketing/marketing-ui";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { NEAR_ME_VALUE, useLocateCity } from "@/hooks/use-locate-city";
import { formatPhotographerExperience } from "@/lib/photographer-presentation";
import {
  formatPublicPhotographerBudget,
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
import {
  type PhotographerSuggestion,
  SearchSuggestionsList,
  usePhotographerSuggestions,
} from "./search-suggestions";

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
  const { locate, isLocating } = useLocateCity(onLocationChange);
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const listId = useId();
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(-1);
  const {
    suggestions,
    loading: suggestLoading,
    active: suggestActive,
  } = usePhotographerSuggestions(searchInput, appliedFilters.location ?? null);
  const showSuggestions = suggestOpen && suggestActive;

  // New text, new list: nothing highlighted until the arrows are used.
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset on input
  useEffect(() => setHighlighted(-1), [searchInput]);

  function openProfile(suggestion: PhotographerSuggestion) {
    setSuggestOpen(false);
    router.push(`/p/${suggestion.slug}` as Route);
  }

  function searchAll() {
    setSuggestOpen(false);
    formRef.current?.requestSubmit();
  }

  function onSearchKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (!showSuggestions) {
      if (event.key === "ArrowDown") setSuggestOpen(true);
      return;
    }
    const last = suggestions.length; // the "search all" row
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setHighlighted((index) => (index >= last ? 0 : index + 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setHighlighted((index) => (index <= 0 ? last : index - 1));
    } else if (event.key === "Escape") {
      setSuggestOpen(false);
    } else if (event.key === "Enter") {
      const picked = suggestions[highlighted];
      if (picked) {
        event.preventDefault();
        openProfile(picked);
      } else {
        setSuggestOpen(false);
      }
    }
  }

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
          // navbar, instead of stopping at the content column. Unpinned it is
          // transparent so the white page shows behind the search form.
          marketingFont,
          "sticky top-20 z-40 -mx-4 px-4 py-3 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8",
          "before:pointer-events-none before:absolute before:inset-y-0 before:left-1/2 before:-z-10 before:w-screen before:-translate-x-1/2 before:border-b before:border-transparent before:bg-transparent before:transition-[box-shadow,border-color,background-color] before:duration-200",
          // Pinned, the chips move up to the bar; the same height goes into
          // the bottom margin so the content below does not jump.
          isStuck && "lg:mb-[68px]",
          isStuck &&
            "before:border-slate-200 before:bg-white/95 before:shadow-[0_8px_24px_-18px_rgba(15,23,42,0.35)] before:backdrop-blur-md max-md:before:bg-white/95",
        )}
      >
        {/* Unpinned, the form sits in a soft grey ring; pinned, the
            ring collapses so the bar stays compact under the navbar. */}
        <div
          className={cn(
            "relative mx-auto w-full animate-in rounded-full fade-in slide-in-from-bottom-3 transition-all duration-500 ease-out",
            isStuck
              ? "max-w-3xl p-0"
              : "max-w-2xl border border-slate-200 bg-slate-50 p-1.5 shadow-[0_12px_40px_-16px_rgba(15,23,42,0.25)] sm:p-2",
          )}
        >
          <form
            ref={formRef}
            onSubmit={onSearchSubmit}
            className={cn(
              "flex w-full items-center rounded-full border bg-white p-1.5 transition-[box-shadow,border-color] focus-within:shadow-[0_10px_32px_-12px_rgba(15,23,42,0.35)]",
              isStuck
                ? "border-slate-200 shadow-[0_6px_24px_-10px_rgba(15,23,42,0.25)] focus-within:border-slate-300"
                : "border-slate-200",
            )}
          >
            <label
              className={cn(
                "group relative flex min-w-0 flex-1 cursor-text items-center gap-3 rounded-full px-4 transition-colors hover:bg-slate-50 focus-within:bg-slate-50 sm:px-6",
                isStuck ? "py-1.5" : "py-2 sm:py-2.5",
              )}
            >
              <Search className="size-4 shrink-0 text-slate-500" />
              <span className="relative flex min-w-0 flex-1 flex-col">
                {searchInput ? null : (
                  <TypewriterPlaceholder
                    className={cn("text-sm", !isStuck && "sm:text-base")}
                  />
                )}
                <input
                  type="text"
                  inputMode="search"
                  enterKeyHint="search"
                  autoComplete="off"
                  value={searchInput}
                  onChange={(event) => {
                    onSearchInputChange(event.target.value);
                    setSuggestOpen(true);
                  }}
                  onFocus={() => setSuggestOpen(true)}
                  onBlur={() => setSuggestOpen(false)}
                  onKeyDown={onSearchKeyDown}
                  role="combobox"
                  aria-autocomplete="list"
                  aria-expanded={showSuggestions}
                  aria-controls={listId}
                  aria-activedescendant={
                    showSuggestions && highlighted >= 0
                      ? `${listId}-${highlighted}`
                      : undefined
                  }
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
              className="hidden h-7 w-px bg-slate-200 sm:block"
            />

            <div className="hidden w-52 shrink-0 sm:block">
              <Select
                value={appliedFilters.location ?? ANY_CITY_VALUE}
                onValueChange={(value) => {
                  if (value === NEAR_ME_VALUE) {
                    void locate();
                    return;
                  }
                  onLocationChange(
                    value === ANY_CITY_VALUE ? null : (value as Location),
                  );
                }}
                disabled={isInteractionDisabled || isLocating}
              >
                <SelectTrigger
                  aria-label="City"
                  className={cn(
                    "h-auto! w-full rounded-full! border-0 bg-transparent px-6 text-left shadow-none hover:bg-slate-50 focus-visible:ring-0 data-[state=open]:bg-slate-50 data-[state=open]:ring-0",
                    isStuck ? "py-1.5" : "py-2.5",
                  )}
                >
                  <span className="flex min-w-0 flex-col items-start">
                    <span
                      className={cn(
                        "flex items-center gap-1.5 text-sm text-slate-700",
                        !isStuck && "sm:text-base",
                      )}
                    >
                      {isLocating ? (
                        <LoaderCircle className="size-4 animate-spin text-slate-500" />
                      ) : (
                        <MapPin className="size-4 text-slate-500" />
                      )}
                      <SelectValue />
                    </span>
                  </span>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NEAR_ME_VALUE}>
                    <span className="flex items-center gap-2 font-medium text-primary">
                      <LocateFixed className="size-4" aria-hidden />
                      Use my location
                    </span>
                  </SelectItem>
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
                  : "size-11 lg:w-auto lg:px-6",
              )}
            >
              {isRefreshing ? (
                <LoaderCircle className="size-4 animate-spin" />
              ) : (
                <Search
                  className={isStuck ? "size-4" : "size-[18px]"}
                  strokeWidth={2.5}
                />
              )}
              <span
                className={cn(
                  "hidden lg:inline",
                  isStuck ? "text-sm" : "text-[15px]",
                )}
              >
                Search
              </span>
            </button>
          </form>

          {showSuggestions ? (
            <SearchSuggestionsList
              id={listId}
              query={searchInput}
              suggestions={suggestions}
              loading={suggestLoading}
              highlighted={highlighted}
              onHover={setHighlighted}
              onPick={openProfile}
              onSearchAll={searchAll}
            />
          ) : null}

          {isStuck ? null : <HeroTrustBadges />}
        </div>

        <div
          className={cn(
            "flex items-center gap-2 transition-[margin] duration-200",
            // From lg the chips leave room for the trust badges under the bar.
            isStuck ? "mt-3" : "mt-6 sm:mt-8 lg:mt-20",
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

// Each claim is backed by copy elsewhere on the site: the hero ("Verified
// photographers"), and the FAQ (free for customers; payments are handled
// directly between client and photographer). Keep them in step.
const HERO_TRUST_BADGES = [
  { icon: ShieldCheck, label: "Verified photographers" },
  { icon: BadgeCheck, label: "Free for customers" },
  { icon: Handshake, label: "Deal directly, no middlemen" },
] as const;

/**
 * Trust badges under the hero search bar. Only shown from lg; positioned
 * absolutely so they take no space
 * in the sticky bar and simply drop away once it pins.
 */
function HeroTrustBadges() {
  return (
    <ul className="absolute top-full left-1/2 mt-7 hidden w-max -translate-x-1/2 animate-in items-center fill-mode-both text-base font-medium xl:text-[17px] text-slate-700 delay-300 duration-700 fade-in slide-in-from-bottom-2 lg:flex">
      {HERO_TRUST_BADGES.map(({ icon: Icon, label }, index) => (
        <li key={label} className="flex items-center">
          {index > 0 ? (
            <span aria-hidden className="mx-6 h-6 w-px bg-slate-300" />
          ) : null}
          <Icon aria-hidden className="mr-2.5 size-5 shrink-0 text-primary" />
          {label}
        </li>
      ))}
    </ul>
  );
}

const PLACEHOLDER_WORDS = ["Photographer", "Studio", "Name"];

/**
 * "Search by <word>" placeholder that types and erases the word in a loop,
 * drawn over the empty input (the input's own aria-label names the field).
 * Shows the first word statically when the user prefers reduced motion.
 */
function TypewriterPlaceholder({ className }: { className?: string }) {
  const [wordIndex, setWordIndex] = useState(0);
  const [length, setLength] = useState(PLACEHOLDER_WORDS[0].length);
  const [isDeleting, setIsDeleting] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduceMotion(query.matches);
    const onChange = (event: MediaQueryListEvent) =>
      setReduceMotion(event.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);

  const word = PLACEHOLDER_WORDS[wordIndex];

  useEffect(() => {
    if (reduceMotion) return;

    let delay = isDeleting ? 55 : 95;
    if (!isDeleting && length === word.length) delay = 1800;
    if (isDeleting && length === 0) delay = 300;

    const timer = window.setTimeout(() => {
      if (!isDeleting && length === word.length) {
        setIsDeleting(true);
      } else if (isDeleting && length === 0) {
        setIsDeleting(false);
        setWordIndex((index) => (index + 1) % PLACEHOLDER_WORDS.length);
      } else {
        setLength((value) => value + (isDeleting ? -1 : 1));
      }
    }, delay);

    return () => window.clearTimeout(timer);
  }, [isDeleting, length, reduceMotion, word.length]);

  return (
    <span
      aria-hidden
      className={cn(
        "pointer-events-none absolute inset-y-0 left-0 flex items-center truncate text-slate-500",
        className,
      )}
    >
      Search by&nbsp;
      <span className="font-semibold text-slate-700">
        {reduceMotion ? word : word.slice(0, length)}
      </span>
      {reduceMotion ? null : (
        <span className="ml-px inline-block h-[1.1em] w-px animate-pulse bg-slate-500" />
      )}
    </span>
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
  onClearFilter,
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
  onClearFilter: (key: "budget" | "date") => void;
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
      {appliedFilters.budget ? (
        <ActiveFilterChip
          label={formatPublicPhotographerBudget(appliedFilters.budget)}
          onRemove={() => onClearFilter("budget")}
        />
      ) : null}
      {appliedFilters.date ? (
        <ActiveFilterChip
          label={`Free on ${new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${appliedFilters.date}T00:00:00Z`))}`}
          onRemove={() => onClearFilter("date")}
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
