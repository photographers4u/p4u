/**
 * Outreach segments for selling P4U Studio to photographers already on
 * Photographers4U. Labels and rules live here so the page, the CSV export and
 * the service agree.
 */

export const SALES_SEGMENTS = ["warm", "listed", "cold", "excluded"] as const;
export type SalesSegment = (typeof SALES_SEGMENTS)[number];

/** How far back "recent" engagement counts. */
export const SALES_WINDOW_DAYS = 90;

export const SALES_SEGMENT_META: Record<
  SalesSegment,
  { letter: string; label: string; who: string; approach: string }
> = {
  warm: {
    letter: "A",
    label: "Warm",
    who: `Approved profiles with views or enquiries in the last ${SALES_WINDOW_DAYS} days, or anyone who has used Studio`,
    approach: "Personal WhatsApp from the founder, call if no reply",
  },
  listed: {
    letter: "B",
    label: "Listed",
    who: "Approved or pending profiles with no Studio use",
    approach: "WhatsApp sequence, booking page pre-built",
  },
  cold: {
    letter: "C",
    label: "Cold",
    who: "Drafts, abandoned onboarding, imported profiles and sign-ups with no profile",
    approach: "WhatsApp broadcast in batches, lighter offer",
  },
  excluded: {
    letter: "–",
    label: "Not targeted",
    who: "Paying or trial customers, rejected profiles and banned accounts",
    approach: "Leave out of outreach",
  },
};

export const SALES_SORTS = [
  "engaged",
  "last_active",
  "views",
  "newest",
] as const;
export type SalesSort = (typeof SALES_SORTS)[number];

export const SALES_SORT_LABELS: Record<SalesSort, string> = {
  engaged: "Most engaged",
  last_active: "Last active",
  views: "Most views",
  newest: "Newest sign-up",
};

export function parseSalesSegment(value: string | undefined): SalesSegment {
  return SALES_SEGMENTS.includes(value as SalesSegment)
    ? (value as SalesSegment)
    : "warm";
}

export function parseSalesSort(value: string | undefined): SalesSort {
  return SALES_SORTS.includes(value as SalesSort)
    ? (value as SalesSort)
    : "engaged";
}
