"use client";

import { Search, X } from "lucide-react";
import type { Route } from "next";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";

const ALL = "__all__";

export type FilterSelect = {
  param: string;
  allLabel: string;
  options: { value: string; label: string }[];
};

/** Search box + dropdown filters that live in the URL query string. */
export function StudioFilters({
  placeholder,
  selects = [],
}: {
  placeholder: string;
  selects?: FilterSelect[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();
  const currentQ = searchParams.get("q") ?? "";
  const [q, setQ] = useState(currentQ);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // The last `q` this box pushed to the URL, so its own round-trip doesn't
  // overwrite what the user kept typing meanwhile.
  const pushedQ = useRef(currentQ);

  useEffect(() => {
    if (currentQ !== pushedQ.current) {
      pushedQ.current = currentQ;
      setQ(currentQ);
    }
  }, [currentQ]);

  useEffect(() => () => clearTimeout(timer.current), []);

  function update(changes: Record<string, string | null>) {
    const next = new URLSearchParams(searchParams.toString());
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    const query = next.toString();
    startTransition(() => {
      router.replace(`${pathname}${query ? `?${query}` : ""}` as Route, {
        scroll: false,
      });
    });
  }

  function onSearchChange(value: string) {
    setQ(value);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      pushedQ.current = value.trim();
      update({ q: value.trim() || null });
    }, 300);
  }

  const hasFilters =
    !!currentQ || selects.some((select) => searchParams.get(select.param));

  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-2 transition-opacity",
        isPending && "opacity-70",
      )}
    >
      <div className="relative min-w-56 flex-1">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={q}
          onChange={(event) => onSearchChange(event.target.value)}
          placeholder={placeholder}
          className="h-9 bg-white pl-9"
          aria-label="Search"
        />
      </div>
      {selects.map((select) => (
        <Select
          key={select.param}
          value={searchParams.get(select.param) ?? ALL}
          onValueChange={(value) =>
            update({ [select.param]: value === ALL ? null : value })
          }
        >
          <SelectTrigger className="h-9 min-w-36 bg-white">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>{select.allLabel}</SelectItem>
            {select.options.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ))}
      {hasFilters && (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            clearTimeout(timer.current);
            setQ("");
            pushedQ.current = "";
            update({
              q: null,
              ...Object.fromEntries(selects.map((s) => [s.param, null])),
            });
          }}
        >
          <X />
          Clear
        </Button>
      )}
    </div>
  );
}
