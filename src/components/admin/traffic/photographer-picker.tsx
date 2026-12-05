"use client";

import { Search } from "lucide-react";
import type { Route } from "next";
import { useRouter, useSearchParams } from "next/navigation";
import { useId, useMemo, useState } from "react";
import { cn } from "@/lib/utils";

export type PhotographerOption = {
  id: string;
  name: string;
  city: string | null;
  isPublished: boolean;
};

/**
 * Type to find a photographer and open their engagement page. Keeps the
 * dashboard's date range and segment filters.
 */
export function PhotographerPicker({
  options,
  selectedId,
}: {
  options: PhotographerOption[];
  selectedId?: string;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const listId = useId();
  const selected = options.find((option) => option.id === selectedId);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  const matches = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const list = needle
      ? options.filter(
          (option) =>
            option.name.toLowerCase().includes(needle) ||
            option.city?.toLowerCase().includes(needle),
        )
      : options;
    return list.slice(0, 12);
  }, [options, query]);

  function choose(option: PhotographerOption) {
    const params = new URLSearchParams(searchParams.toString());
    params.delete("q");
    params.delete("sort");
    const query = params.toString();
    setOpen(false);
    setQuery("");
    router.push(
      `/admin/traffic/photographers/${option.id}${query ? `?${query}` : ""}` as Route,
    );
  }

  return (
    <div className="relative w-full max-w-md">
      <Search
        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400"
        aria-hidden
      />
      <input
        type="search"
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-label="Find a photographer"
        placeholder={
          selected
            ? `Viewing ${selected.name}: type to switch`
            : `Find a photographer (${options.length})`
        }
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setActive(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setActive((index) => Math.min(index + 1, matches.length - 1));
          } else if (event.key === "ArrowUp") {
            event.preventDefault();
            setActive((index) => Math.max(index - 1, 0));
          } else if (event.key === "Enter") {
            const option = matches[active];
            if (option) {
              event.preventDefault();
              choose(option);
            }
          } else if (event.key === "Escape") {
            setOpen(false);
          }
        }}
        className="h-10 w-full rounded-md border border-slate-200 bg-white pr-3 pl-9 text-sm shadow-sm outline-none focus:border-slate-400"
      />
      {open && matches.length > 0 ? (
        <div
          id={listId}
          role="listbox"
          className="absolute z-20 mt-1 max-h-80 w-full overflow-auto rounded-md border border-slate-200 bg-white py-1 shadow-lg"
        >
          {matches.map((option, index) => (
            <div
              key={option.id}
              role="option"
              tabIndex={-1}
              aria-selected={index === active}
              onMouseDown={(event) => {
                event.preventDefault();
                choose(option);
              }}
              onMouseEnter={() => setActive(index)}
              className={cn(
                "flex cursor-pointer items-center justify-between gap-3 px-3 py-2 text-sm",
                index === active && "bg-slate-100",
              )}
            >
              <span className="truncate font-medium">{option.name}</span>
              <span className="shrink-0 text-xs text-slate-500">
                {option.city ?? "No city"}
                {option.isPublished ? "" : " · hidden"}
              </span>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
