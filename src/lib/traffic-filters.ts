import {
  getSearchParamFirstValue,
  type SearchParamsRecord,
} from "@/lib/search-params";

/**
 * Filters for the admin Website traffic dashboard, kept in the URL so every
 * tab, the CSV export and a shared link show the same slice of traffic.
 */

export const TRAFFIC_PRESETS = ["today", "7d", "30d", "90d", "12m"] as const;
export type TrafficPreset = (typeof TRAFFIC_PRESETS)[number];
export const DEFAULT_TRAFFIC_PRESET: TrafficPreset = "30d";

export const TRAFFIC_PRESET_LABELS: Record<TrafficPreset | "custom", string> = {
  today: "Today",
  "7d": "Last 7 days",
  "30d": "Last 30 days",
  "90d": "Last 90 days",
  "12m": "Last 12 months",
  custom: "Custom range",
};

/** Segment filters, matched against each visit's fields. */
export const TRAFFIC_SEGMENT_KEYS = [
  "country",
  "region",
  "city",
  "device",
  "os",
  "channel",
] as const;
export type TrafficSegmentKey = (typeof TRAFFIC_SEGMENT_KEYS)[number];

export const TRAFFIC_SEGMENT_LABELS: Record<TrafficSegmentKey, string> = {
  country: "Country",
  region: "State",
  city: "City",
  device: "Device",
  os: "OS",
  channel: "Source",
};

export type TrafficSegment = Partial<Record<TrafficSegmentKey, string>>;

/** Country filter values for India / outside India. */
export const INDIA_COUNTRY = "IN";
export const OUTSIDE_INDIA_COUNTRY = "!IN";

export type TrafficFilters = {
  preset: TrafficPreset | "custom";
  /** YYYY-MM-DD, inclusive, India time. Only for "custom". */
  from: string | null;
  to: string | null;
  segment: TrafficSegment;
};

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const presetSet = new Set<string>(TRAFFIC_PRESETS);

function validDate(value: string | undefined) {
  return value && DATE.test(value) && !Number.isNaN(Date.parse(value))
    ? value
    : null;
}

export function parseTrafficFilters(
  params: SearchParamsRecord,
): TrafficFilters {
  const range = getSearchParamFirstValue(params.range);
  const from = validDate(getSearchParamFirstValue(params.from));
  const to = validDate(getSearchParamFirstValue(params.to));

  const segment: TrafficSegment = {};
  for (const key of TRAFFIC_SEGMENT_KEYS) {
    const value = getSearchParamFirstValue(params[key])?.trim();
    if (value) segment[key] = value.slice(0, 100);
  }

  if (range === "custom" && from && to) {
    return {
      preset: "custom",
      from: from <= to ? from : to,
      to: from <= to ? to : from,
      segment,
    };
  }

  return {
    preset:
      range && presetSet.has(range)
        ? (range as TrafficPreset)
        : DEFAULT_TRAFFIC_PRESET,
    from: null,
    to: null,
    segment,
  };
}

/** Query string for the given filters, with optional changes applied. */
export function trafficFiltersQuery(
  filters: TrafficFilters,
  changes: Partial<
    Omit<TrafficFilters, "segment"> & { segment: TrafficSegment }
  > = {},
) {
  const next = { ...filters, ...changes };
  const params = new URLSearchParams();
  if (next.preset === "custom" && next.from && next.to) {
    params.set("range", "custom");
    params.set("from", next.from);
    params.set("to", next.to);
  } else if (next.preset !== DEFAULT_TRAFFIC_PRESET) {
    params.set("range", next.preset);
  }
  for (const key of TRAFFIC_SEGMENT_KEYS) {
    const value = next.segment[key];
    if (value) params.set(key, value);
  }
  const query = params.toString();
  return query ? `?${query}` : "";
}

export function hasTrafficSegment(filters: TrafficFilters) {
  return Object.values(filters.segment).some(Boolean);
}
