"use client";

import { CalendarRange, Download, X } from "lucide-react";
import type { Route } from "next";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { SearchParamsRecord } from "@/lib/search-params";
import {
  INDIA_COUNTRY,
  OUTSIDE_INDIA_COUNTRY,
  parseTrafficFilters,
  TRAFFIC_PRESET_LABELS,
  TRAFFIC_PRESETS,
  TRAFFIC_SEGMENT_KEYS,
  TRAFFIC_SEGMENT_LABELS,
  type TrafficFilters,
  type TrafficSegmentKey,
  trafficFiltersQuery,
} from "@/lib/traffic-filters";
import { cn } from "@/lib/utils";

const ANY = "__any__";

const DEVICE_OPTIONS = [
  { value: "mobile", label: "Phone" },
  { value: "tablet", label: "Tablet" },
  { value: "desktop", label: "Computer" },
];

const CHANNEL_OPTIONS = [
  { value: "direct", label: "Direct" },
  { value: "search", label: "Search engines" },
  { value: "social", label: "Social media" },
  { value: "referral", label: "Other websites" },
  { value: "campaign", label: "Campaigns" },
];

const countryNames = new Intl.DisplayNames(["en"], { type: "region" });

function countryLabel(code: string) {
  if (code === OUTSIDE_INDIA_COUNTRY) return "Outside India";
  try {
    return code.length === 2 ? (countryNames.of(code) ?? code) : code;
  } catch {
    return code;
  }
}

const SEGMENT_VALUE_LABELS: Partial<
  Record<TrafficSegmentKey, Record<string, string>>
> = {
  device: Object.fromEntries(DEVICE_OPTIONS.map((o) => [o.value, o.label])),
  channel: Object.fromEntries(CHANNEL_OPTIONS.map((o) => [o.value, o.label])),
};

function todayInIndia() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(
    new Date(),
  );
}

/**
 * Date range and segment filters for every Website traffic tab. Filters live
 * in the URL; tables add segment filters when a row is clicked.
 */
export function TrafficFilterBar() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();

  const filters = parseTrafficFilters(
    Object.fromEntries(searchParams.entries()) as SearchParamsRecord,
  );
  const [customOpen, setCustomOpen] = useState(filters.preset === "custom");
  const [from, setFrom] = useState(filters.from ?? "");
  const [to, setTo] = useState(filters.to ?? todayInIndia());

  function apply(next: Partial<TrafficFilters>) {
    startTransition(() => {
      router.push(`${pathname}${trafficFiltersQuery(filters, next)}` as Route, {
        scroll: false,
      });
    });
  }

  function setSegment(key: TrafficSegmentKey, value: string | null) {
    const segment = { ...filters.segment };
    if (value) segment[key] = value;
    else delete segment[key];
    apply({ segment });
  }

  const activeSegments = TRAFFIC_SEGMENT_KEYS.filter(
    (key) => filters.segment[key],
  );

  return (
    <div
      className={cn(
        "flex flex-col gap-3 transition-opacity",
        isPending && "opacity-60",
      )}
    >
      <div className="flex flex-wrap items-center gap-2">
        <Select
          value={customOpen ? "custom" : filters.preset}
          onValueChange={(value) => {
            if (value === "custom") {
              setCustomOpen(true);
              return;
            }
            setCustomOpen(false);
            apply({
              preset: value as TrafficFilters["preset"],
              from: null,
              to: null,
            });
          }}
        >
          <SelectTrigger className="h-9 w-44 bg-white" aria-label="Date range">
            <CalendarRange className="size-4 text-slate-500" />
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {TRAFFIC_PRESETS.map((preset) => (
              <SelectItem key={preset} value={preset}>
                {TRAFFIC_PRESET_LABELS[preset]}
              </SelectItem>
            ))}
            <SelectItem value="custom">
              {TRAFFIC_PRESET_LABELS.custom}
            </SelectItem>
          </SelectContent>
        </Select>

        {customOpen ? (
          <form
            className="flex flex-wrap items-center gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (from && to) apply({ preset: "custom", from, to });
            }}
          >
            <input
              type="date"
              value={from}
              max={to || undefined}
              onChange={(event) => setFrom(event.target.value)}
              aria-label="From"
              className="h-9 rounded-md border border-slate-200 bg-white px-2 text-sm"
              required
            />
            <span className="text-sm text-slate-400">to</span>
            <input
              type="date"
              value={to}
              min={from || undefined}
              max={todayInIndia()}
              onChange={(event) => setTo(event.target.value)}
              aria-label="To"
              className="h-9 rounded-md border border-slate-200 bg-white px-2 text-sm"
              required
            />
            <button
              type="submit"
              className="h-9 rounded-md bg-slate-900 px-3 text-sm font-medium text-white hover:bg-slate-700"
            >
              Apply
            </button>
          </form>
        ) : null}

        <Select
          value={
            filters.segment.country === INDIA_COUNTRY ||
            filters.segment.country === OUTSIDE_INDIA_COUNTRY
              ? filters.segment.country
              : filters.segment.country
                ? "other"
                : ANY
          }
          onValueChange={(value) => {
            if (value === "other") return;
            setSegment("country", value === ANY ? null : value);
          }}
        >
          <SelectTrigger className="h-9 w-40 bg-white" aria-label="Country">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ANY}>All countries</SelectItem>
            <SelectItem value={INDIA_COUNTRY}>India only</SelectItem>
            <SelectItem value={OUTSIDE_INDIA_COUNTRY}>Outside India</SelectItem>
            {filters.segment.country &&
            filters.segment.country !== INDIA_COUNTRY &&
            filters.segment.country !== OUTSIDE_INDIA_COUNTRY ? (
              <SelectItem value="other">
                {countryLabel(filters.segment.country)}
              </SelectItem>
            ) : null}
          </SelectContent>
        </Select>

        <Select
          value={filters.segment.device ?? ANY}
          onValueChange={(value) =>
            setSegment("device", value === ANY ? null : value)
          }
        >
          <SelectTrigger className="h-9 w-36 bg-white" aria-label="Device">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ANY}>All devices</SelectItem>
            {DEVICE_OPTIONS.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select
          value={filters.segment.channel ?? ANY}
          onValueChange={(value) =>
            setSegment("channel", value === ANY ? null : value)
          }
        >
          <SelectTrigger className="h-9 w-40 bg-white" aria-label="Source">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ANY}>All sources</SelectItem>
            {CHANNEL_OPTIONS.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <a
          href={`/admin/traffic/export${trafficFiltersQuery(filters)}`}
          className="ml-auto inline-flex h-9 items-center gap-2 rounded-md border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 shadow-sm transition hover:bg-slate-50"
        >
          <Download className="size-4" aria-hidden />
          Download CSV
        </a>
      </div>

      {activeSegments.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-slate-500">
            Showing only:
          </span>
          {activeSegments.map((key) => {
            const value = filters.segment[key] ?? "";
            return (
              <span
                key={key}
                className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white py-1 pr-1.5 pl-3 text-xs text-slate-700"
              >
                <span className="text-slate-500">
                  {TRAFFIC_SEGMENT_LABELS[key]}:
                </span>
                <span className="font-medium">
                  {key === "country"
                    ? countryLabel(value)
                    : (SEGMENT_VALUE_LABELS[key]?.[value] ?? value)}
                </span>
                <button
                  type="button"
                  onClick={() => setSegment(key, null)}
                  aria-label={`Remove ${TRAFFIC_SEGMENT_LABELS[key]} filter`}
                  className="flex size-5 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100"
                >
                  <X className="size-3" />
                </button>
              </span>
            );
          })}
          <button
            type="button"
            onClick={() => apply({ segment: {} })}
            className="text-xs font-medium text-slate-600 underline-offset-2 hover:underline"
          >
            Clear all
          </button>
        </div>
      ) : (
        <p className="text-xs text-slate-500">
          Tip: click a city, state, device or source in any table to filter the
          whole dashboard by it.
        </p>
      )}
    </div>
  );
}
