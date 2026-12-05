"use client";

import { ArrowUpRight, MapPin, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { apiClient } from "@/lib/api-client";
import { getInitials } from "@/lib/studio";
import { cn } from "@/lib/utils";
import { CITIES } from "@/zod/helpers";

export type PhotographerSuggestion = {
  id: string;
  name: string;
  slug: string;
  avatar: string | null;
  locationCity: string | null;
};

const MIN_LENGTH = 2;
const DEBOUNCE_MS = 150;

/** Fetches name suggestions for `query`, debounced; stale replies dropped. */
export function usePhotographerSuggestions(
  query: string,
  location: string | null,
) {
  const [suggestions, setSuggestions] = useState<PhotographerSuggestion[]>([]);
  const [loading, setLoading] = useState(false);
  const trimmed = query.trim();

  useEffect(() => {
    if (trimmed.length < MIN_LENGTH) {
      setSuggestions([]);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const city = CITIES.find((value) => value === location);
        const response = await apiClient.photographers.suggest.$get({
          query: { q: trimmed, ...(city ? { location: city } : {}) },
        });
        if (!response.ok) throw new Error("suggest failed");
        const payload = (await response.json()) as {
          suggestions: PhotographerSuggestion[];
        };
        if (!cancelled) setSuggestions(payload.suggestions);
      } catch {
        if (!cancelled) setSuggestions([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, DEBOUNCE_MS);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [trimmed, location]);

  return { suggestions, loading, active: trimmed.length >= MIN_LENGTH };
}

/**
 * Dropdown under the search bar: matching photographers (open their
 * profile) plus a "search for" row that runs the full search.
 */
export function SearchSuggestionsList({
  id,
  query,
  suggestions,
  loading,
  highlighted,
  onHover,
  onPick,
  onSearchAll,
}: {
  id: string;
  query: string;
  suggestions: PhotographerSuggestion[];
  loading: boolean;
  /** Index into suggestions; `suggestions.length` = the "search for" row. */
  highlighted: number;
  onHover: (index: number) => void;
  onPick: (suggestion: PhotographerSuggestion) => void;
  onSearchAll: () => void;
}) {
  return (
    <div className="absolute inset-x-0 top-full z-50 mt-2 overflow-hidden rounded-2xl border border-slate-200 bg-white text-left shadow-[0_18px_48px_-16px_rgba(15,23,42,0.35)]">
      <div
        id={id}
        role="listbox"
        aria-label="Photographer suggestions"
        tabIndex={-1}
        // Keep focus in the input so the list doesn't close before a click.
        onMouseDown={(event) => event.preventDefault()}
      >
        {suggestions.length === 0 && !loading ? (
          <p className="px-5 py-3 text-sm text-slate-500">
            No photographer named like “{query.trim()}”.
          </p>
        ) : null}
        {suggestions.length === 0 && loading ? (
          <p className="px-5 py-3 text-sm text-slate-500">Searching…</p>
        ) : null}
        {suggestions.map((suggestion, index) => (
          // biome-ignore lint/a11y/useKeyWithClickEvents: the combobox input drives the keyboard (aria-activedescendant)
          <div
            key={suggestion.id}
            tabIndex={-1}
            id={`${id}-${index}`}
            role="option"
            aria-selected={highlighted === index}
            onMouseEnter={() => onHover(index)}
            onClick={() => onPick(suggestion)}
            className={cn(
              "flex cursor-pointer items-center gap-3 px-4 py-2.5 transition-colors",
              highlighted === index ? "bg-slate-100" : "hover:bg-slate-50",
            )}
          >
            {suggestion.avatar ? (
              // biome-ignore lint/performance/noImgElement: small remote avatar
              <img
                src={suggestion.avatar}
                alt=""
                className="size-9 shrink-0 rounded-full object-cover"
                loading="lazy"
              />
            ) : (
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                {getInitials(suggestion.name)}
              </span>
            )}
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-slate-900">
                {suggestion.name}
              </span>
              {suggestion.locationCity && (
                <span className="flex items-center gap-1 text-xs text-slate-500">
                  <MapPin className="size-3" />
                  {suggestion.locationCity}
                </span>
              )}
            </span>
            <ArrowUpRight className="size-4 shrink-0 text-slate-400" />
          </div>
        ))}
        {/* biome-ignore lint/a11y/useKeyWithClickEvents: the combobox input drives the keyboard (aria-activedescendant) */}
        <div
          tabIndex={-1}
          id={`${id}-${suggestions.length}`}
          role="option"
          aria-selected={highlighted === suggestions.length}
          onMouseEnter={() => onHover(suggestions.length)}
          onClick={onSearchAll}
          className={cn(
            "flex cursor-pointer items-center gap-3 border-t border-slate-100 px-5 py-3 text-sm text-slate-700 transition-colors",
            highlighted === suggestions.length
              ? "bg-slate-100"
              : "hover:bg-slate-50",
          )}
        >
          <Search className="size-4 text-slate-500" />
          Search all for “<span className="font-medium">{query.trim()}</span>”
        </div>
      </div>
    </div>
  );
}
