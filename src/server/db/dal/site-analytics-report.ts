import "server-only";

import type { Document } from "mongodb";
import type { TrafficSegment, TrafficSegmentKey } from "@/lib/traffic-filters";
import { collections } from "@/server/db";
import type { AnalyticsWindow } from "@/server/db/dal/admin-analytics";

/** Day and week boundaries follow India time. */
export const TRAFFIC_TIMEZONE = "Asia/Kolkata";

export type TrafficBucket = "hour" | "day" | "week";

export type TrafficScope = {
  window: AnalyticsWindow;
  segment: TrafficSegment;
  /** Browsers left out of every report: staff and automated visits. */
  excludedVisitorIds?: string[];
};

function excludeVisitors(scope: TrafficScope): Document {
  return scope.excludedVisitorIds?.length
    ? { visitorId: { $nin: scope.excludedVisitorIds } }
    : {};
}

// ---------------------------------------------------------------------------
// Matching
// ---------------------------------------------------------------------------

const SESSION_FIELDS: Record<TrafficSegmentKey, string> = {
  country: "geo.countryCode",
  region: "geo.region",
  city: "geo.city",
  device: "device.type",
  os: "device.os",
  channel: "channel",
};

/** Page views and events repeat these visit fields under flat names. */
const FLAT_FIELDS: Record<TrafficSegmentKey, string> = {
  country: "countryCode",
  region: "region",
  city: "city",
  device: "deviceType",
  os: "os",
  channel: "channel",
};

function segmentMatch(
  segment: TrafficSegment,
  fields: Record<TrafficSegmentKey, string>,
) {
  const match: Document = {};
  for (const [key, raw] of Object.entries(segment)) {
    if (!raw) continue;
    // "!IN" means "anything but IN" (the "Outside India" filter).
    const negate = raw.startsWith("!");
    const value = negate ? raw.slice(1) : raw;
    // "Unknown" rows in the tables stand for a missing value.
    const target = value === "Unknown" ? null : value;
    match[fields[key as TrafficSegmentKey]] = negate
      ? { $nin: [target, null] }
      : target;
  }
  return match;
}

export function sessionMatch(scope: TrafficScope, extra: Document = {}) {
  return {
    startedAt: { $gte: scope.window.since, $lt: scope.window.until },
    ...excludeVisitors(scope),
    ...segmentMatch(scope.segment, SESSION_FIELDS),
    ...extra,
  };
}

export function flatMatch(scope: TrafficScope, extra: Document = {}) {
  return {
    createdAt: { $gte: scope.window.since, $lt: scope.window.until },
    ...excludeVisitors(scope),
    ...segmentMatch(scope.segment, FLAT_FIELDS),
    ...extra,
  };
}

function hasSegment(scope: TrafficScope) {
  return Object.values(scope.segment).some(Boolean);
}

function truncate(bucket: TrafficBucket, field: string) {
  return {
    $dateTrunc: {
      date: `$${field}`,
      unit: bucket,
      timezone: TRAFFIC_TIMEZONE,
      ...(bucket === "week" ? { startOfWeek: "monday" } : {}),
    },
  };
}

const truthy = (path: string) => ({
  $sum: { $cond: [{ $eq: [`$${path}`, true] }, 1, 0] },
});

// ---------------------------------------------------------------------------
// Visit metrics
// ---------------------------------------------------------------------------

const GROUP_METRICS = {
  sessions: { $sum: 1 },
  visitorSet: { $addToSet: "$visitorId" },
  pageviews: { $sum: "$pageviews" },
  engagedMs: { $sum: "$engagedMs" },
  bounces: { $sum: { $cond: [{ $lte: ["$pageviews", 1] }, 1, 0] } },
  mobile: { $sum: { $cond: [{ $eq: ["$device.type", "mobile"] }, 1, 0] } },
  ios: {
    $sum: { $cond: [{ $in: ["$device.os", ["iOS", "iPadOS"]] }, 1, 0] },
  },
  searched: truthy("funnel.searched"),
  viewedProfile: truthy("funnel.viewedProfile"),
  contactIntent: truthy("funnel.contactIntent"),
  contacted: truthy("funnel.contacted"),
  signedUp: truthy("funnel.signedUp"),
  latitude: { $avg: "$geo.latitude" },
  longitude: { $avg: "$geo.longitude" },
} as const;

const PROJECT_METRICS = {
  sessions: 1,
  visitors: { $size: "$visitorSet" },
  pageviews: 1,
  engagedMs: 1,
  bounces: 1,
  mobile: 1,
  ios: 1,
  searched: 1,
  viewedProfile: 1,
  contactIntent: 1,
  contacted: 1,
  signedUp: 1,
  latitude: 1,
  longitude: 1,
} as const;

export type BreakdownMetrics = {
  sessions: number;
  visitors: number;
  pageviews: number;
  engagedMs: number;
  bounces: number;
  mobile: number;
  ios: number;
  searched: number;
  viewedProfile: number;
  contactIntent: number;
  contacted: number;
  signedUp: number;
  latitude: number | null;
  longitude: number | null;
};

export type BreakdownRow = BreakdownMetrics & { key: Record<string, string> };

const EMPTY_METRICS: BreakdownMetrics = {
  sessions: 0,
  visitors: 0,
  pageviews: 0,
  engagedMs: 0,
  bounces: 0,
  mobile: 0,
  ios: 0,
  searched: 0,
  viewedProfile: 0,
  contactIntent: 0,
  contacted: 0,
  signedUp: 0,
  latitude: null,
  longitude: null,
};

/** Visits grouped by the given fields (dotted paths), biggest groups first. */
async function breakdown(
  scope: TrafficScope,
  fields: Record<string, string>,
  { limit, match = {} }: { limit: number; match?: Document },
): Promise<BreakdownRow[]> {
  const groupId = Object.fromEntries(
    Object.entries(fields).map(([alias, path]) => [
      alias,
      { $ifNull: [`$${path}`, "Unknown"] },
    ]),
  );

  const rows = await collections.siteSession
    .aggregate<BreakdownMetrics & { _id: Record<string, string> }>([
      { $match: sessionMatch(scope, match) },
      { $group: { _id: groupId, ...GROUP_METRICS } },
      { $project: PROJECT_METRICS },
      { $sort: { sessions: -1 } },
      { $limit: limit },
    ])
    .toArray();

  return rows.map(({ _id, ...metrics }) => ({ key: _id, ...metrics }));
}

// ---------------------------------------------------------------------------
// Core Web Vitals
// ---------------------------------------------------------------------------

/** Google's thresholds: good up to the first, poor above the second. */
export const VITAL_THRESHOLDS = {
  lcp: [2500, 4000],
  inp: [200, 500],
  cls: [0.1, 0.25],
  fcp: [1800, 3000],
  ttfb: [800, 1800],
} as const;

export type VitalName = keyof typeof VITAL_THRESHOLDS;
const VITAL_NAMES = Object.keys(VITAL_THRESHOLDS) as VitalName[];

function p75(name: VitalName) {
  return {
    $percentile: {
      input: `$vitals.${name}`,
      p: [0.75],
      method: "approximate",
    },
  };
}

export type VitalsRow = {
  key: string;
  samples: number;
} & Record<VitalName, number | null>;

const VITALS_GROUP = {
  samples: { $sum: 1 },
  ...Object.fromEntries(VITAL_NAMES.map((name) => [name, p75(name)])),
};

function unwrapVitals(row: Document): Record<VitalName, number | null> {
  return Object.fromEntries(
    VITAL_NAMES.map((name) => {
      const value = Array.isArray(row[name]) ? row[name][0] : null;
      return [name, typeof value === "number" ? value : null];
    }),
  ) as Record<VitalName, number | null>;
}

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

export const siteAnalyticsReportDal = {
  breakdown,

  async getTotals(scope: TrafficScope) {
    const [row] = await collections.siteSession
      .aggregate<BreakdownMetrics & { newVisitors: number }>([
        { $match: sessionMatch(scope) },
        {
          $group: {
            _id: null,
            ...GROUP_METRICS,
            newVisitorSet: {
              $addToSet: {
                $cond: ["$isNewVisitor", "$visitorId", "$$REMOVE"],
              },
            },
          },
        },
        {
          $project: {
            ...PROJECT_METRICS,
            newVisitors: { $size: "$newVisitorSet" },
          },
        },
      ])
      .toArray();

    // Visitors who declined analytics have no location or device, so they
    // only count when no segment is selected.
    const anonymousPageviews = hasSegment(scope)
      ? 0
      : await collections.sitePageview.countDocuments({
          anonymous: true,
          createdAt: { $gte: scope.window.since, $lt: scope.window.until },
        });

    const totals = row ?? { ...EMPTY_METRICS, newVisitors: 0 };
    return {
      ...totals,
      returningVisitors: Math.max(0, totals.visitors - totals.newVisitors),
      anonymousPageviews,
    };
  },

  async getSeries(scope: TrafficScope, bucket: TrafficBucket) {
    return collections.siteSession
      .aggregate<{
        bucket: Date;
        sessions: number;
        visitors: number;
        pageviews: number;
        contactIntent: number;
      }>([
        { $match: sessionMatch(scope) },
        {
          $group: {
            _id: truncate(bucket, "startedAt"),
            sessions: { $sum: 1 },
            visitorSet: { $addToSet: "$visitorId" },
            pageviews: { $sum: "$pageviews" },
            contactIntent: truthy("funnel.contactIntent"),
          },
        },
        { $sort: { _id: 1 } },
        {
          $project: {
            _id: 0,
            bucket: "$_id",
            sessions: 1,
            visitors: { $size: "$visitorSet" },
            pageviews: 1,
            contactIntent: 1,
          },
        },
      ])
      .toArray();
  },

  /** Visits by hour of day and day of week (India time). */
  async getWeekHourGrid(scope: TrafficScope) {
    return collections.siteSession
      .aggregate<{ day: number; hour: number; sessions: number }>([
        { $match: sessionMatch(scope) },
        {
          $group: {
            _id: {
              day: {
                $isoDayOfWeek: {
                  date: "$startedAt",
                  timezone: TRAFFIC_TIMEZONE,
                },
              },
              hour: {
                $hour: { date: "$startedAt", timezone: TRAFFIC_TIMEZONE },
              },
            },
            sessions: { $sum: 1 },
          },
        },
        {
          $project: {
            _id: 0,
            day: "$_id.day",
            hour: "$_id.hour",
            sessions: 1,
          },
        },
      ])
      .toArray();
  },

  async getLocalities(scope: TrafficScope, limit: number) {
    return breakdown(
      scope,
      {
        locality: "locality.locality",
        city: "locality.city",
        region: "locality.region",
      },
      { limit, match: { locality: { $ne: null } } },
    );
  },

  async countLocatedSessions(scope: TrafficScope) {
    return collections.siteSession.countDocuments(
      sessionMatch(scope, { locality: { $ne: null } }),
    );
  },

  async getPages(scope: TrafficScope, limit: number) {
    return collections.sitePageview
      .aggregate<{
        path: string;
        views: number;
        visitors: number;
        avgEngagedMs: number | null;
        mobileViews: number;
      }>([
        { $match: flatMatch(scope) },
        {
          $group: {
            _id: "$path",
            views: { $sum: 1 },
            visitorSet: { $addToSet: "$visitorId" },
            avgEngagedMs: { $avg: "$engagedMs" },
            mobileViews: {
              $sum: { $cond: [{ $eq: ["$deviceType", "mobile"] }, 1, 0] },
            },
          },
        },
        { $sort: { views: -1 } },
        { $limit: limit },
        {
          $project: {
            _id: 0,
            path: "$_id",
            views: 1,
            visitors: {
              $size: {
                $filter: {
                  input: "$visitorSet",
                  cond: { $ne: ["$$this", null] },
                },
              },
            },
            avgEngagedMs: 1,
            mobileViews: 1,
          },
        },
      ])
      .toArray();
  },

  /** How many visits started and ended on each path. */
  async getEntrancesAndExits(scope: TrafficScope, paths: string[]) {
    if (paths.length === 0)
      return new Map<string, { entrances: number; exits: number }>();
    const [entrances, exits] = await Promise.all(
      (["entryPath", "exitPath"] as const).map((field) =>
        collections.siteSession
          .aggregate<{ _id: string; count: number }>([
            { $match: sessionMatch(scope, { [field]: { $in: paths } }) },
            { $group: { _id: `$${field}`, count: { $sum: 1 } } },
          ])
          .toArray(),
      ),
    );
    const result = new Map<string, { entrances: number; exits: number }>();
    for (const path of paths) result.set(path, { entrances: 0, exits: 0 });
    for (const row of entrances ?? []) {
      const entry = result.get(row._id);
      if (entry) entry.entrances = row.count;
    }
    for (const row of exits ?? []) {
      const entry = result.get(row._id);
      if (entry) entry.exits = row.count;
    }
    return result;
  },

  // --- Search demand -------------------------------------------------------

  async getSearchSummary(scope: TrafficScope) {
    const [row] = await collections.siteEvent
      .aggregate<{
        searches: number;
        sessions: number;
        zeroResults: number;
        avgResults: number | null;
      }>([
        { $match: flatMatch(scope, { type: "search" }) },
        {
          $group: {
            _id: null,
            searches: { $sum: 1 },
            sessionSet: { $addToSet: "$sessionId" },
            zeroResults: {
              $sum: { $cond: [{ $eq: ["$search.resultCount", 0] }, 1, 0] },
            },
            avgResults: { $avg: "$search.resultCount" },
          },
        },
        {
          $project: {
            _id: 0,
            searches: 1,
            sessions: { $size: "$sessionSet" },
            zeroResults: 1,
            avgResults: 1,
          },
        },
      ])
      .toArray();
    return (
      row ?? { searches: 0, sessions: 0, zeroResults: 0, avgResults: null }
    );
  },

  /** Searches grouped by a field of the search (or "specialities", unwound). */
  async getSearchBreakdown(
    scope: TrafficScope,
    field: "query" | "location" | "specialities",
    limit: number,
  ) {
    const path = `$search.${field}`;
    return collections.siteEvent
      .aggregate<{
        key: string | null;
        searches: number;
        sessions: number;
        zeroResults: number;
        avgResults: number;
        cities: string[];
      }>([
        { $match: flatMatch(scope, { type: "search" }) },
        ...(field === "specialities" ? [{ $unwind: path }] : []),
        ...(field === "query"
          ? [{ $match: { "search.query": { $nin: [null, ""] } } }]
          : []),
        {
          $group: {
            _id: path,
            searches: { $sum: 1 },
            sessionSet: { $addToSet: "$sessionId" },
            zeroResults: {
              $sum: { $cond: [{ $eq: ["$search.resultCount", 0] }, 1, 0] },
            },
            avgResults: { $avg: "$search.resultCount" },
            citySet: { $addToSet: "$city" },
          },
        },
        { $sort: { searches: -1 } },
        { $limit: limit },
        {
          $project: {
            _id: 0,
            key: "$_id",
            searches: 1,
            sessions: { $size: "$sessionSet" },
            zeroResults: 1,
            avgResults: 1,
            cities: {
              $slice: [
                {
                  $filter: {
                    input: "$citySet",
                    cond: { $ne: ["$$this", null] },
                  },
                },
                3,
              ],
            },
          },
        },
      ])
      .toArray();
  },

  async getZeroResultSearches(scope: TrafficScope, limit: number) {
    return collections.siteEvent
      .find(flatMatch(scope, { type: "search", "search.resultCount": 0 }), {
        projection: {
          search: 1,
          city: 1,
          region: 1,
          deviceType: 1,
          createdAt: 1,
        },
        sort: { createdAt: -1 },
        limit,
      })
      .toArray();
  },

  async getSearchSeries(scope: TrafficScope, bucket: TrafficBucket) {
    return collections.siteEvent
      .aggregate<{ bucket: Date; searches: number; zeroResults: number }>([
        { $match: flatMatch(scope, { type: "search" }) },
        {
          $group: {
            _id: truncate(bucket, "createdAt"),
            searches: { $sum: 1 },
            zeroResults: {
              $sum: { $cond: [{ $eq: ["$search.resultCount", 0] }, 1, 0] },
            },
          },
        },
        { $sort: { _id: 1 } },
        { $project: { _id: 0, bucket: "$_id", searches: 1, zeroResults: 1 } },
      ])
      .toArray();
  },

  /** Live photographer profiles per listed city. */
  async getSupplyByCity() {
    const rows = await collections.photographer
      .aggregate<{ _id: string | null; photographers: number }>([
        { $match: { isPublished: true } },
        { $group: { _id: "$locationCity", photographers: { $sum: 1 } } },
      ])
      .toArray();
    return new Map(
      rows.map((row) => [row._id ?? "Unknown", row.photographers]),
    );
  },

  /** Live photographer profiles per speciality slug, plus its name. */
  async getSupplyBySpeciality() {
    const rows = await collections.photographerSpeciality
      .aggregate<{ _id: string; name: string; photographers: number }>([
        {
          $lookup: {
            from: collections.photographer.collectionName,
            localField: "photographerId",
            foreignField: "_id",
            pipeline: [
              { $match: { isPublished: true } },
              { $project: { _id: 1 } },
            ],
            as: "live",
          },
        },
        { $match: { "live.0": { $exists: true } } },
        { $group: { _id: "$specialityId", photographers: { $sum: 1 } } },
        {
          $lookup: {
            from: collections.speciality.collectionName,
            localField: "_id",
            foreignField: "_id",
            pipeline: [{ $project: { slug: 1, name: 1 } }],
            as: "speciality",
          },
        },
        { $unwind: "$speciality" },
        {
          $project: {
            _id: "$speciality.slug",
            name: "$speciality.name",
            photographers: 1,
          },
        },
      ])
      .toArray();
    return new Map(rows.map((row) => [row._id, row]));
  },

  // --- Speed -----------------------------------------------------------------

  async getVitalsSummary(scope: TrafficScope) {
    const match = flatMatch(scope, { "vitals.lcp": { $exists: true } });
    const [row] = await collections.sitePageview
      .aggregate([
        { $match: match },
        {
          $group: {
            _id: null,
            ...VITALS_GROUP,
            ...Object.fromEntries(
              (["lcp", "inp", "cls"] as const).flatMap((name) => {
                const [good, poor] = VITAL_THRESHOLDS[name];
                const value = `$vitals.${name}`;
                return [
                  [
                    `${name}Good`,
                    {
                      $sum: {
                        $cond: [
                          {
                            $and: [
                              { $isNumber: value },
                              { $lte: [value, good] },
                            ],
                          },
                          1,
                          0,
                        ],
                      },
                    },
                  ],
                  [
                    `${name}Poor`,
                    {
                      $sum: {
                        $cond: [
                          {
                            $and: [
                              { $isNumber: value },
                              { $gt: [value, poor] },
                            ],
                          },
                          1,
                          0,
                        ],
                      },
                    },
                  ],
                  [
                    `${name}Count`,
                    { $sum: { $cond: [{ $isNumber: value }, 1, 0] } },
                  ],
                ];
              }),
            ),
          },
        },
      ])
      .toArray();

    if (!row) return null;
    return {
      samples: row.samples as number,
      p75: unwrapVitals(row),
      distribution: Object.fromEntries(
        (["lcp", "inp", "cls"] as const).map((name) => {
          const count = (row[`${name}Count`] as number) || 0;
          const good = (row[`${name}Good`] as number) || 0;
          const poor = (row[`${name}Poor`] as number) || 0;
          return [
            name,
            {
              count,
              good: count ? good / count : 0,
              poor: count ? poor / count : 0,
              needsImprovement: count ? (count - good - poor) / count : 0,
            },
          ];
        }),
      ) as Record<
        "lcp" | "inp" | "cls",
        { count: number; good: number; needsImprovement: number; poor: number }
      >,
    };
  },

  async getVitalsBreakdown(
    scope: TrafficScope,
    field: "deviceType" | "connection" | "city" | "path" | "os",
    limit: number,
  ): Promise<VitalsRow[]> {
    const rows = await collections.sitePageview
      .aggregate([
        { $match: flatMatch(scope, { "vitals.lcp": { $exists: true } }) },
        {
          $group: {
            _id: { $ifNull: [`$${field}`, "Unknown"] },
            ...VITALS_GROUP,
          },
        },
        { $sort: { samples: -1 } },
        { $limit: limit },
      ])
      .toArray();
    return rows.map((row) => ({
      key: String(row._id),
      samples: row.samples as number,
      ...unwrapVitals(row),
    }));
  },

  // --- Retention -------------------------------------------------------------

  /**
   * New visitors per week (India time), with the weeks they came back in.
   * Only visitors first seen inside the lookback can be placed in a cohort.
   */
  async getCohortVisitors(scope: TrafficScope) {
    return collections.siteSession
      .aggregate<{ firstWeek: Date; weeks: Date[] }>([
        { $match: sessionMatch(scope) },
        {
          $group: {
            _id: "$visitorId",
            firstSeen: {
              $min: { $cond: ["$isNewVisitor", "$startedAt", null] },
            },
            weeks: { $addToSet: truncate("week", "startedAt") },
          },
        },
        { $match: { firstSeen: { $ne: null } } },
        {
          $project: {
            _id: 0,
            firstWeek: truncate("week", "firstSeen"),
            weeks: 1,
          },
        },
      ])
      .toArray();
  },

  // --- Live ------------------------------------------------------------------

  async getActiveSessions(since: Date, limit: number) {
    const match = { lastSeenAt: { $gte: since } };
    const [count, sessions, pages] = await Promise.all([
      collections.siteSession.countDocuments(match),
      collections.siteSession
        .find(match, {
          projection: {
            startedAt: 1,
            lastSeenAt: 1,
            pageviews: 1,
            exitPath: 1,
            channel: 1,
            referrerHost: 1,
            userId: 1,
            "geo.city": 1,
            "geo.region": 1,
            "geo.countryCode": 1,
            "locality.locality": 1,
            "device.type": 1,
            "device.model": 1,
            "device.vendor": 1,
            "device.os": 1,
            "device.osVersion": 1,
            "device.browser": 1,
          },
          sort: { lastSeenAt: -1 },
          limit,
        })
        .toArray(),
      collections.siteSession
        .aggregate<{ _id: string; sessions: number }>([
          { $match: match },
          { $group: { _id: "$exitPath", sessions: { $sum: 1 } } },
          { $sort: { sessions: -1 } },
          { $limit: 6 },
        ])
        .toArray(),
    ]);
    return { count, sessions, pages };
  },

  async getPageviewsPerMinute(since: Date) {
    return collections.sitePageview
      .aggregate<{ minute: Date; views: number }>([
        { $match: { createdAt: { $gte: since } } },
        {
          $group: {
            _id: { $dateTrunc: { date: "$createdAt", unit: "minute" } },
            views: { $sum: 1 },
          },
        },
        { $sort: { _id: 1 } },
        { $project: { _id: 0, minute: "$_id", views: 1 } },
      ])
      .toArray();
  },
};
