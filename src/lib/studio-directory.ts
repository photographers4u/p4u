import type { SearchParamsRecord } from "@/lib/search-params";

export const STUDIO_ACTIVE_DAYS = 30;
export const STUDIO_DIRECTORY_PAGE_SIZE = 50;

export const STUDIO_USAGE_STATUSES = ["active", "dormant", "never"] as const;
export type StudioUsageStatus = (typeof STUDIO_USAGE_STATUSES)[number];

export const STUDIO_USAGE_LABELS: Record<StudioUsageStatus, string> = {
  active: "Active",
  dormant: "Dormant",
  never: "Never used",
};

export const STUDIO_DIRECTORY_SORTS = [
  "last_active",
  "newest",
  "projects",
  "enquiries",
  "revenue",
  "name",
] as const;
export type StudioDirectorySort = (typeof STUDIO_DIRECTORY_SORTS)[number];

export const STUDIO_SORT_LABELS: Record<StudioDirectorySort, string> = {
  last_active: "Recently active",
  newest: "Newest studio",
  projects: "Most projects",
  enquiries: "Most enquiries",
  revenue: "Most payments",
  name: "Name A–Z",
};

export type StudioDirectoryFilters = {
  q: string;
  status: StudioUsageStatus | "all";
  kind: "all" | "solo" | "studio";
  city: string;
  landing: "any" | "yes" | "no";
  sort: StudioDirectorySort;
  page: number;
};

function first(value: string | string[] | undefined) {
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? "";
}

function oneOf<T extends string>(
  value: string,
  allowed: readonly T[],
  fallback: T,
): T {
  return (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback;
}

export function parseStudioDirectoryFilters(
  params: SearchParamsRecord,
): StudioDirectoryFilters {
  return {
    q: first(params.q).slice(0, 100),
    status: oneOf(
      first(params.status),
      ["all", ...STUDIO_USAGE_STATUSES],
      "all",
    ),
    kind: oneOf(first(params.kind), ["all", "solo", "studio"], "all"),
    city: first(params.city).slice(0, 60),
    landing: oneOf(first(params.landing), ["any", "yes", "no"], "any"),
    sort: oneOf(first(params.sort), STUDIO_DIRECTORY_SORTS, "last_active"),
    page: Math.max(1, Number.parseInt(first(params.page), 10) || 1),
  };
}

/** URL for the directory with `changes` applied; defaults are left out. */
export function buildStudioDirectoryHref(
  filters: StudioDirectoryFilters,
  changes: Partial<StudioDirectoryFilters> = {},
) {
  const next = { ...filters, page: 1, ...changes };
  const params = new URLSearchParams();
  if (next.q) params.set("q", next.q);
  if (next.status !== "all") params.set("status", next.status);
  if (next.kind !== "all") params.set("kind", next.kind);
  if (next.city) params.set("city", next.city);
  if (next.landing !== "any") params.set("landing", next.landing);
  if (next.sort !== "last_active") params.set("sort", next.sort);
  if (next.page > 1) params.set("page", String(next.page));
  const query = params.toString();
  return query ? `/admin/studios?${query}` : "/admin/studios";
}
