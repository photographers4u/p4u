import "server-only";

import type { TrafficFilters } from "@/lib/traffic-filters";
import { collections } from "@/server/db";
import { flatMatch } from "@/server/db/dal/site-analytics-report";
import { loadTrafficScope } from "@/server/services/admin-site-analytics";

const PAGE_GROUPS: [RegExp, string][] = [
  [/^\/$/, "Home and search"],
  [/^\/p\//, "Photographer profile"],
  [/^\/photographers\//, "City page"],
  [/^\/(become-a-photographer|join-us)$/, "Join as a photographer"],
  [/^\/(onboarding|studio\/profile\/setup)$/, "Photographer onboarding"],
  [/^\/(login|register|forgot-password|reset-password)/, "Sign in or sign up"],
  [/^\/(p4u-studio|pricing)$/, "P4U Studio landing"],
  [/^\/studio(\/|$)/, "P4U Studio (signed in)"],
  [/^\/dashboard(\/|$)/, "Client dashboard"],
  [/^\/book\//, "Studio booking page"],
  [/^\/(d|i|q|s|portal|review)\//, "Client links (quotes, photos…)"],
];

/** Pages of the same kind, so 700 profiles read as one row. */
export function pageGroup(path: string) {
  return PAGE_GROUPS.find(([pattern]) => pattern.test(path))?.[1] ?? path;
}

type Step = {
  _id: { path: string; next: string | null };
  views: number;
  engagedMs: number;
  timedViews: number;
};

export type JourneyPage = {
  page: string;
  views: number;
  exits: number;
  exitRate: number;
  avgSeconds: number | null;
  /** Where people went next, most common first (without leaving). */
  next: { page: string; views: number }[];
};

/** Where people go from each page, and where visits end. */
export async function getTrafficJourneys(filters: TrafficFilters) {
  const { scope } = await loadTrafficScope(filters);
  const steps = await collections.sitePageview
    .aggregate<Step>(
      [
        { $match: flatMatch(scope, { anonymous: false }) },
        {
          $setWindowFields: {
            partitionBy: "$sessionId",
            sortBy: { createdAt: 1 },
            output: { next: { $shift: { output: "$path", by: 1 } } },
          },
        },
        {
          $group: {
            _id: { path: "$path", next: { $ifNull: ["$next", null] } },
            views: { $sum: 1 },
            engagedMs: { $sum: "$engagedMs" },
            timedViews: { $sum: { $cond: [{ $gt: ["$engagedMs", 0] }, 1, 0] } },
          },
        },
      ],
      { allowDiskUse: true },
    )
    .toArray();

  const pages = new Map<
    string,
    {
      views: number;
      exits: number;
      engagedMs: number;
      timed: number;
      next: Map<string, number>;
    }
  >();
  for (const { _id, views, engagedMs, timedViews } of steps) {
    const key = pageGroup(_id.path);
    const page = pages.get(key) ?? {
      views: 0,
      exits: 0,
      engagedMs: 0,
      timed: 0,
      next: new Map<string, number>(),
    };
    page.views += views;
    page.engagedMs += engagedMs;
    page.timed += timedViews;
    if (_id.next === null) {
      page.exits += views;
    } else {
      const next = pageGroup(_id.next);
      page.next.set(next, (page.next.get(next) ?? 0) + views);
    }
    pages.set(key, page);
  }

  const rows: JourneyPage[] = [...pages]
    .map(([page, data]) => ({
      page,
      views: data.views,
      exits: data.exits,
      exitRate: data.exits / data.views,
      avgSeconds: data.timed ? data.engagedMs / data.timed / 1000 : null,
      next: [...data.next]
        .map(([label, views]) => ({ page: label, views }))
        .sort((a, b) => b.views - a.views)
        .slice(0, 3),
    }))
    .sort((a, b) => b.views - a.views);

  return {
    pages: rows.slice(0, 25),
    exits: [...rows].sort((a, b) => b.exits - a.exits).slice(0, 8),
    totalExits: rows.reduce((sum, row) => sum + row.exits, 0),
  };
}
