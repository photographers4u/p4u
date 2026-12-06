import {
  parseAsInteger,
  parseAsNativeArrayOf,
  parseAsString,
  parseAsStringLiteral,
} from "nuqs/server";
import { z } from "zod";
import {
  getSearchParamFirstValue,
  getSearchParamValues,
  parsePositiveIntSearchParam,
  type SearchParamsRecord,
  type SearchParamValue,
} from "@/lib/search-params";
import { CITIES, EXPERIENCE_YEARS, NAME_MAX_LENGTH } from "@/zod/helpers";

export const PUBLIC_PHOTOGRAPHER_EXPLORE_SORTS = [
  "recommended",
  "newest",
  "oldest",
  "name_asc",
  "name_desc",
] as const;

export type PublicPhotographerExploreSort =
  (typeof PUBLIC_PHOTOGRAPHER_EXPLORE_SORTS)[number];

/** "Starting price up to" choices, in rupees. */
export const PUBLIC_PHOTOGRAPHER_BUDGETS = [
  "15000",
  "25000",
  "50000",
  "100000",
  "200000",
] as const;
export type PublicPhotographerBudget =
  (typeof PUBLIC_PHOTOGRAPHER_BUDGETS)[number];

export type PublicPhotographerExploreFilters = {
  /** Max starting price (rupees); null = any. */
  budget: PublicPhotographerBudget | null;
  /** `YYYY-MM-DD`; hides opted-in photographers booked that day. */
  date: string | null;
  experience: (typeof EXPERIENCE_YEARS)[number] | null;
  location: (typeof CITIES)[number] | null;
  query: string;
  sort: PublicPhotographerExploreSort;
  specialities: string[];
};

const DEFAULT_QUERY = "";
const DEFAULT_SPECIALITIES: string[] = [];
const sortSet = new Set<string>(PUBLIC_PHOTOGRAPHER_EXPLORE_SORTS);
const experienceSet = new Set<string>(EXPERIENCE_YEARS);
const locationSet = new Set<string>(CITIES);
const MAX_SPECIALITY_FILTERS = 12;
export const PUBLIC_PHOTOGRAPHER_EXPLORE_PAGE_SIZE = 12;
const rawSearchParamSchema = z
  .union([z.string(), z.array(z.string())])
  .optional();

export const publicPhotographerExploreQuerySchema = z.object({
  budget: rawSearchParamSchema,
  date: rawSearchParamSchema,
  experience: rawSearchParamSchema,
  location: rawSearchParamSchema,
  page: rawSearchParamSchema,
  q: rawSearchParamSchema,
  sort: rawSearchParamSchema,
  speciality: rawSearchParamSchema,
});

export const DEFAULT_PUBLIC_PHOTOGRAPHER_EXPLORE_SORT: PublicPhotographerExploreSort =
  "recommended";

export const publicPhotographerExploreQueryStateParsers = {
  budget: parseAsStringLiteral(PUBLIC_PHOTOGRAPHER_BUDGETS),
  date: parseAsString,
  experience: parseAsStringLiteral(EXPERIENCE_YEARS),
  location: parseAsStringLiteral(CITIES),
  page: parseAsInteger.withDefault(1),
  q: parseAsString.withDefault(DEFAULT_QUERY),
  sort: parseAsStringLiteral(PUBLIC_PHOTOGRAPHER_EXPLORE_SORTS).withDefault(
    DEFAULT_PUBLIC_PHOTOGRAPHER_EXPLORE_SORT,
  ),
  speciality:
    parseAsNativeArrayOf(parseAsString).withDefault(DEFAULT_SPECIALITIES),
};

export const DEFAULT_PUBLIC_PHOTOGRAPHER_EXPLORE_FILTERS: PublicPhotographerExploreFilters =
  {
    budget: null,
    date: null,
    experience: null,
    location: null,
    query: DEFAULT_QUERY,
    sort: DEFAULT_PUBLIC_PHOTOGRAPHER_EXPLORE_SORT,
    specialities: DEFAULT_SPECIALITIES,
  };

function normalizeQuery(value: string | undefined) {
  return value?.trim().slice(0, NAME_MAX_LENGTH) ?? DEFAULT_QUERY;
}

function isPublicPhotographerExploreSort(
  value: string | undefined,
): value is PublicPhotographerExploreSort {
  return typeof value === "string" && sortSet.has(value);
}

function isExperienceValue(
  value: string | undefined,
): value is (typeof EXPERIENCE_YEARS)[number] {
  return typeof value === "string" && experienceSet.has(value);
}

function isLocationValue(
  value: string | undefined,
): value is (typeof CITIES)[number] {
  return typeof value === "string" && locationSet.has(value);
}

function isSpecialitySlug(value: string) {
  return /^[a-z0-9-]+$/.test(value);
}

function normalizeSpecialities(values: SearchParamValue) {
  const seen = new Set<string>();

  return getSearchParamValues(values)
    .flatMap((value) => value.split(","))
    .map((value) => value.trim().toLowerCase())
    .filter((value) => value.length > 0 && isSpecialitySlug(value))
    .filter((value) => {
      if (seen.has(value)) {
        return false;
      }

      seen.add(value);
      return true;
    })
    .slice(0, MAX_SPECIALITY_FILTERS);
}

const budgetSet = new Set<string>(PUBLIC_PHOTOGRAPHER_BUDGETS);

function normalizeBudget(value: string | null | undefined) {
  return value && budgetSet.has(value)
    ? (value as PublicPhotographerBudget)
    : null;
}

/** A real calendar day, not in the past (IST), within ~18 months. */
function normalizeDate(value: string | null | undefined) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const time = Date.parse(`${value}T00:00:00Z`);
  if (Number.isNaN(time)) return null;
  if (new Date(time).toISOString().slice(0, 10) !== value) return null;
  const today = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
  const last = new Date(Date.now() + 540 * 864e5).toISOString().slice(0, 10);
  return value >= today && value <= last ? value : null;
}

function normalizeSpecialityList(values: string[]) {
  return normalizeSpecialities(values);
}

export function normalizePublicPhotographerExploreFilters(input: {
  budget?: string | null | undefined;
  date?: string | null | undefined;
  experience: string | null | undefined;
  location: string | null | undefined;
  query: string | null | undefined;
  sort: string | null | undefined;
  specialities: string[];
}): PublicPhotographerExploreFilters {
  const experience = input.experience ?? undefined;
  const location = input.location ?? undefined;
  const sort = input.sort ?? undefined;

  return {
    budget: normalizeBudget(input.budget),
    date: normalizeDate(input.date),
    experience: isExperienceValue(experience) ? experience : null,
    location: isLocationValue(location) ? location : null,
    query: normalizeQuery(input.query ?? undefined),
    sort: isPublicPhotographerExploreSort(sort)
      ? sort
      : DEFAULT_PUBLIC_PHOTOGRAPHER_EXPLORE_SORT,
    specialities: normalizeSpecialityList(input.specialities),
  };
}

export function normalizePublicPhotographerExplorePage(
  page: number | null | undefined,
) {
  if (!page || page < 1 || !Number.isFinite(page)) {
    return 1;
  }

  return Math.floor(page);
}

export function getPublicPhotographerExploreFilters(
  params: SearchParamsRecord,
): PublicPhotographerExploreFilters {
  return normalizePublicPhotographerExploreFilters({
    budget: getSearchParamFirstValue(params.budget) ?? null,
    date: getSearchParamFirstValue(params.date) ?? null,
    experience: getSearchParamFirstValue(params.experience) ?? null,
    location: getSearchParamFirstValue(params.location) ?? null,
    query: getSearchParamFirstValue(params.q) ?? null,
    sort: getSearchParamFirstValue(params.sort) ?? null,
    specialities: getSearchParamValues(params.speciality),
  });
}

export function getPublicPhotographerExplorePageFromParams(
  params: SearchParamsRecord,
) {
  return normalizePublicPhotographerExplorePage(
    parsePositiveIntSearchParam(params.page),
  );
}

export function buildPublicPhotographerExploreApiQuery(
  filters: PublicPhotographerExploreFilters,
  options?: {
    page?: number;
  },
) {
  const query: Record<string, string | string[]> = {};

  if (filters.query) {
    query.q = filters.query;
  }

  if (filters.sort !== DEFAULT_PUBLIC_PHOTOGRAPHER_EXPLORE_SORT) {
    query.sort = filters.sort;
  }

  if (filters.experience) {
    query.experience = filters.experience;
  }

  if (filters.location) {
    query.location = filters.location;
  }

  if (filters.specialities.length > 0) {
    query.speciality = filters.specialities;
  }

  if (filters.budget) {
    query.budget = filters.budget;
  }

  if (filters.date) {
    query.date = filters.date;
  }

  if (options?.page && options.page > 1) {
    query.page = String(options.page);
  }

  return query;
}

export function buildPublicPhotographerExploreSearchParams(
  filters: PublicPhotographerExploreFilters,
  options?: {
    page?: number;
  },
) {
  const searchParams = new URLSearchParams();
  const query = buildPublicPhotographerExploreApiQuery(filters, options);

  for (const [key, value] of Object.entries(query)) {
    if (Array.isArray(value)) {
      for (const entry of value) {
        searchParams.append(key, entry);
      }
      continue;
    }

    searchParams.set(key, value);
  }

  return searchParams;
}

export function getPublicPhotographerExploreSortLabel(
  sort: PublicPhotographerExploreSort,
) {
  switch (sort) {
    case "oldest":
      return "Oldest";
    case "name_asc":
      return "Name A-Z";
    case "name_desc":
      return "Name Z-A";
    case "newest":
      return "Newest";
    default:
      return "Recommended";
  }
}

export function getPublicPhotographerExploreDialogFilterCount(
  filters: Pick<
    PublicPhotographerExploreFilters,
    "experience" | "location" | "sort" | "specialities"
  > &
    Partial<Pick<PublicPhotographerExploreFilters, "budget" | "date">>,
) {
  return (
    Number(Boolean(filters.budget)) +
    Number(Boolean(filters.date)) +
    Number(filters.sort !== DEFAULT_PUBLIC_PHOTOGRAPHER_EXPLORE_SORT) +
    Number(Boolean(filters.experience)) +
    Number(Boolean(filters.location)) +
    filters.specialities.length
  );
}

export function hasActivePublicPhotographerExploreFilters(
  filters: PublicPhotographerExploreFilters,
) {
  return (
    Boolean(filters.query) ||
    filters.sort !== DEFAULT_PUBLIC_PHOTOGRAPHER_EXPLORE_SORT ||
    getPublicPhotographerExploreDialogFilterCount(filters) > 0
  );
}

export function formatPublicPhotographerBudget(
  budget: PublicPhotographerBudget,
) {
  const value = Number(budget);
  return value >= 100000
    ? `Up to ₹${value / 100000} lakh`
    : `Up to ₹${value / 1000}k`;
}
