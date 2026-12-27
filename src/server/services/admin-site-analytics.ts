import "server-only";

import indiaMap from "@/data/india-map.json";
import worldMap from "@/data/world-map.json";
import type { TrafficFilters, TrafficSegmentKey } from "@/lib/traffic-filters";
import { getExcludedVisitors } from "@/server/db/dal/site-analytics-exclusions";
import {
  type BreakdownRow,
  siteAnalyticsReportDal as dal,
  type TrafficBucket,
  type TrafficScope,
  VITAL_THRESHOLDS,
  type VitalName,
  type VitalsRow,
} from "@/server/db/dal/site-analytics-report";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
/** India has no daylight saving: IST is always UTC+5:30. */
const IST_OFFSET = 5.5 * HOUR;

/** Midnight in India for the day containing `date`, as a UTC instant. */
function istMidnight(date: Date) {
  const shifted = date.getTime() + IST_OFFSET;
  return new Date(shifted - (shifted % DAY) - IST_OFFSET);
}

function istDate(value: string) {
  return new Date(Date.parse(`${value}T00:00:00Z`) - IST_OFFSET);
}

const PRESET_DAYS = { "7d": 7, "30d": 30, "90d": 90, "12m": 365 } as const;

/** The selected window, the equal-length one before it, and the bucket size. */
export function resolveTrafficScope(filters: TrafficFilters) {
  const now = new Date();
  let since: Date;
  let until: Date;

  if (filters.preset === "custom" && filters.from && filters.to) {
    since = istDate(filters.from);
    until = new Date(
      Math.min(istDate(filters.to).getTime() + DAY, now.getTime()),
    );
  } else if (filters.preset === "today") {
    since = istMidnight(now);
    until = now;
  } else {
    const days = PRESET_DAYS[filters.preset as keyof typeof PRESET_DAYS] ?? 30;
    since = new Date(istMidnight(now).getTime() - (days - 1) * DAY);
    until = now;
  }

  const length = Math.max(until.getTime() - since.getTime(), HOUR);
  const days = length / DAY;
  const bucket: TrafficBucket =
    days <= 2 ? "hour" : days <= 92 ? "day" : "week";

  const scope: TrafficScope = {
    window: { since, until },
    segment: filters.segment,
  };
  const previous: TrafficScope = {
    window: { since: new Date(since.getTime() - length), until: since },
    segment: filters.segment,
  };
  return { scope, previous, bucket };
}

/**
 * The scope every report uses: the resolved window without staff browsers
 * and automated visits, so the numbers describe real customers.
 */
export async function loadTrafficScope(filters: TrafficFilters) {
  const resolved = resolveTrafficScope(filters);
  const { staff, automated } = await getExcludedVisitors(
    resolved.previous.window.since,
    resolved.scope.window.until,
  );
  const excludedVisitorIds = [...new Set([...staff, ...automated])];
  return {
    ...resolved,
    scope: { ...resolved.scope, excludedVisitorIds },
    previous: { ...resolved.previous, excludedVisitorIds },
  };
}

/**
 * Chart dates are formatted in UTC by the chart, so shift each India-time
 * bucket start by +5:30 to make the label show the Indian date or hour.
 */
function chartDate(bucket: Date) {
  return new Date(bucket.getTime() + IST_OFFSET).toISOString();
}

/** One point per bucket in the window, zero where nothing happened. */
function fillSeries<T extends { bucket: Date }>(
  rows: T[],
  scope: TrafficScope,
  bucket: TrafficBucket,
  empty: Omit<T, "bucket">,
) {
  if (bucket === "week") return rows;
  const step = bucket === "hour" ? HOUR : DAY;
  const byTime = new Map(rows.map((row) => [row.bucket.getTime(), row]));
  const start =
    bucket === "hour"
      ? Math.floor(scope.window.since.getTime() / HOUR) * HOUR
      : istMidnight(scope.window.since).getTime();
  const filled: T[] = [];
  for (let time = start; time < scope.window.until.getTime(); time += step) {
    filled.push(
      byTime.get(time) ?? ({ bucket: new Date(time), ...empty } as T),
    );
  }
  return filled;
}

// ---------------------------------------------------------------------------
// Rows
// ---------------------------------------------------------------------------

export type TrafficRow = {
  label: string;
  detail: string | null;
  /** Segment filter to apply when the row is clicked. */
  filter: { key: TrafficSegmentKey; value: string } | null;
  sessions: number;
  visitors: number;
  pageviews: number;
  avgEngagedSeconds: number;
  pagesPerSession: number;
  bounceRate: number | null;
  mobileShare: number | null;
  iosShare: number | null;
  searchRate: number | null;
  profileRate: number | null;
  contactRate: number | null;
  signups: number;
};

const share = (part: number, total: number) =>
  total > 0 ? part / total : null;

function toRow(
  row: BreakdownRow,
  label: string,
  detail: string | null = null,
  filter: TrafficRow["filter"] = null,
): TrafficRow {
  return {
    label,
    detail,
    filter,
    sessions: row.sessions,
    visitors: row.visitors,
    pageviews: row.pageviews,
    avgEngagedSeconds:
      row.sessions > 0 ? Math.round(row.engagedMs / row.sessions / 1000) : 0,
    pagesPerSession: row.sessions > 0 ? row.pageviews / row.sessions : 0,
    bounceRate: share(row.bounces, row.sessions),
    mobileShare: share(row.mobile, row.sessions),
    iosShare: share(row.ios, row.sessions),
    searchRate: share(row.searched, row.sessions),
    profileRate: share(row.viewedProfile, row.sessions),
    contactRate: share(row.contactIntent, row.sessions),
    signups: row.signedUp,
  };
}

const known = (value: string | undefined) =>
  value && value !== "Unknown" ? value : undefined;
const joinKnown = (...parts: (string | undefined)[]) =>
  parts.filter(known).join(", ") || null;

const countryNames = new Intl.DisplayNames(["en"], { type: "region" });
function countryLabel(code: string) {
  if (code === "Unknown" || code.length !== 2) return code;
  try {
    return countryNames.of(code) ?? code;
  } catch {
    return code;
  }
}

export const CHANNEL_LABELS: Record<string, string> = {
  direct: "Direct",
  search: "Search engines",
  social: "Social media",
  referral: "Other websites",
  campaign: "Campaigns",
  internal: "Internal",
};

export const DEVICE_LABELS: Record<string, string> = {
  mobile: "Phone",
  tablet: "Tablet",
  desktop: "Computer",
  other: "Other",
};

function summarise(totals: Awaited<ReturnType<typeof dal.getTotals>>) {
  return {
    visitors: totals.visitors,
    sessions: totals.sessions,
    pageviews: totals.pageviews + totals.anonymousPageviews,
    anonymousPageviews: totals.anonymousPageviews,
    newVisitors: totals.newVisitors,
    returningVisitors: totals.returningVisitors,
    avgEngagedSeconds:
      totals.sessions > 0
        ? Math.round(totals.engagedMs / totals.sessions / 1000)
        : 0,
    bounceRate: share(totals.bounces, totals.sessions),
    pagesPerSession:
      totals.sessions > 0 ? totals.pageviews / totals.sessions : 0,
    mobileShare: share(totals.mobile, totals.sessions),
    iosShare: share(totals.ios, totals.sessions),
    searched: totals.searched,
    viewedProfile: totals.viewedProfile,
    contactIntent: totals.contactIntent,
    contacted: totals.contacted,
    signedUp: totals.signedUp,
    contactRate: share(totals.contactIntent, totals.sessions),
  };
}

export type TrafficSummary = ReturnType<typeof summarise>;

/** Headline numbers for the selected range only. */
export async function getTrafficTotals(filters: TrafficFilters) {
  const { scope } = await loadTrafficScope(filters);
  return summarise(await dal.getTotals(scope));
}

// ---------------------------------------------------------------------------
// Overview
// ---------------------------------------------------------------------------

type MapProjection = { minLon: number; maxLat: number; kx: number; k: number };
const projection = indiaMap.projection as MapProjection;
const mercator = (lat: number) =>
  Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
const mapTop = mercator(projection.maxLat);

/** Position on the India map canvas, or null outside it. */
function projectToMap(longitude: number, latitude: number) {
  const x = (longitude - projection.minLon) * projection.kx;
  const y = (mapTop - mercator(latitude)) * projection.k;
  return x < 0 || y < 0 || x > indiaMap.width || y > indiaMap.height
    ? null
    : { x, y };
}

const RAD = Math.PI / 180;
const worldProjection = worldMap.projection;

/** Position on the world map canvas (Natural Earth I, as built). */
function projectToWorld(longitude: number, latitude: number) {
  const l = longitude * RAD;
  const p = latitude * RAD;
  const p2 = p * p;
  const p4 = p2 * p2;
  const x =
    l *
    (0.8707 -
      0.131979 * p2 +
      p4 * (-0.013791 + p4 * (0.003971 * p2 - 0.001529 * p4)));
  const y =
    p *
    (1.007226 +
      p2 * (0.015085 + p4 * (-0.044475 + 0.028874 * p2 - 0.005916 * p4)));
  return {
    x: (x - worldProjection.minX) * worldProjection.scale,
    y: (worldProjection.maxY - y) * worldProjection.scale,
  };
}

export async function getTrafficOverview(filters: TrafficFilters) {
  const { scope, previous, bucket } = await loadTrafficScope(filters);
  // The India map shows Indian visits; with "Outside India" selected it stays
  // empty rather than ignoring the filter.
  const indiaOnly = !scope.segment.country || scope.segment.country === "IN";
  const india: TrafficScope = {
    ...scope,
    segment: { ...scope.segment, country: scope.segment.country ?? "IN" },
  };

  const [
    totals,
    previousTotals,
    series,
    grid,
    regions,
    mapCities,
    topCities,
    channels,
    deviceTypes,
    countries,
    worldCities,
  ] = await Promise.all([
    dal.getTotals(scope),
    dal.getTotals(previous),
    dal.getSeries(scope, bucket),
    dal.getWeekHourGrid(scope),
    dal.breakdown(india, { region: "geo.region" }, { limit: 50 }),
    dal.breakdown(
      india,
      { city: "geo.city", region: "geo.region" },
      { limit: 60 },
    ),
    dal.breakdown(
      scope,
      { city: "geo.city", region: "geo.region", country: "geo.countryCode" },
      { limit: 8 },
    ),
    dal.breakdown(scope, { channel: "channel" }, { limit: 6 }),
    dal.breakdown(scope, { type: "device.type" }, { limit: 5 }),
    dal.breakdown(scope, { country: "geo.countryCode" }, { limit: 250 }),
    dal.breakdown(
      scope,
      { city: "geo.city", region: "geo.region", country: "geo.countryCode" },
      { limit: 150 },
    ),
  ]);

  const byCountry = new Map(countries.map((row) => [row.key.country, row]));
  const indiaSessions = byCountry.get("IN")?.sessions ?? 0;
  const locatedSessions = countries
    .filter((row) => row.key.country !== "Unknown")
    .reduce((sum, row) => sum + row.sessions, 0);

  const stateNames = new Set(indiaMap.states.map((state) => state.name));

  return {
    bucket,
    totals: summarise(totals),
    previous: summarise(previousTotals),
    series: fillSeries(series, scope, bucket, {
      sessions: 0,
      visitors: 0,
      pageviews: 0,
      contactIntent: 0,
    }).map((point) => ({
      date: chartDate(point.bucket),
      visitors: point.visitors,
      sessions: point.sessions,
      pageviews: point.pageviews,
      contacts: point.contactIntent,
    })),
    grid,
    map: {
      width: indiaMap.width,
      height: indiaMap.height,
      regions: indiaMap.states.map((state) => {
        const row = regions.find((region) => region.key.region === state.name);
        return {
          id: state.name,
          name: state.name,
          d: state.d,
          sessions: row?.sessions ?? 0,
          visitors: row?.visitors ?? 0,
          contactRate: row ? share(row.contactIntent, row.sessions) : null,
        };
      }),
      points: mapCities.flatMap((row) => {
        if (row.key.city === "Unknown") return [];
        if (row.latitude === null || row.longitude === null) return [];
        const point = projectToMap(row.longitude, row.latitude);
        return point
          ? [
              {
                id: `${row.key.city}|${row.key.region}`,
                label: row.key.city,
                detail: known(row.key.region) ?? null,
                sessions: row.sessions,
                visitors: row.visitors,
                ...point,
              },
            ]
          : [];
      }),
      unmappedSessions: indiaOnly
        ? regions
            .filter((row) => !stateNames.has(row.key.region))
            .reduce((sum, row) => sum + row.sessions, 0)
        : 0,
    },
    world: {
      width: worldMap.width,
      height: worldMap.height,
      regions: worldMap.countries.map((country, index) => {
        const row = country.code ? byCountry.get(country.code) : undefined;
        return {
          id: country.code ?? `x${index}`,
          name: country.name,
          d: country.d,
          sessions: row?.sessions ?? 0,
          visitors: row?.visitors ?? 0,
          contactRate: row ? share(row.contactIntent, row.sessions) : null,
        };
      }),
      // Indian cities have their own map; on the world map they would bury
      // India under overlapping bubbles, so India is shown by its shading.
      points: worldCities.flatMap((row) => {
        if (row.key.city === "Unknown" || row.key.country === "IN") return [];
        if (row.latitude === null || row.longitude === null) return [];
        return [
          {
            id: `${row.key.city}|${row.key.region}|${row.key.country}`,
            label: row.key.city,
            detail: joinKnown(row.key.region, countryLabel(row.key.country)),
            sessions: row.sessions,
            visitors: row.visitors,
            ...projectToWorld(row.longitude, row.latitude),
          },
        ];
      }),
      countryCount: countries.filter((row) => row.key.country !== "Unknown")
        .length,
      internationalShare: share(
        locatedSessions - indiaSessions,
        locatedSessions,
      ),
      unlocatedSessions: byCountry.get("Unknown")?.sessions ?? 0,
    },
    countries: countries.slice(0, 10).map((row) =>
      toRow(row, countryLabel(row.key.country), null, {
        key: "country",
        value: row.key.country,
      }),
    ),
    topCities: topCities.map((row) =>
      toRow(row, row.key.city, joinKnown(row.key.region, row.key.country), {
        key: "city",
        value: row.key.city,
      }),
    ),
    channels: channels.map((row) =>
      toRow(row, CHANNEL_LABELS[row.key.channel] ?? row.key.channel, null, {
        key: "channel",
        value: row.key.channel,
      }),
    ),
    deviceTypes: deviceTypes.map((row) =>
      toRow(row, DEVICE_LABELS[row.key.type] ?? row.key.type, null, {
        key: "device",
        value: row.key.type,
      }),
    ),
  };
}

// ---------------------------------------------------------------------------
// Audience: locations, devices, sources, pages
// ---------------------------------------------------------------------------

/**
 * "iOS 18.6.2" -> "iOS 18": visits per major version across the given
 * operating systems, with each version's share of their combined visits.
 */
function collapseMajorVersions(rows: BreakdownRow[], systems: string[]) {
  const byMajor = new Map<string, number>();
  for (const row of rows) {
    if (!systems.includes(row.key.os)) continue;
    const version = row.key.version ?? "Unknown";
    const label =
      version === "Unknown"
        ? `${row.key.os} (version unknown)`
        : `${row.key.os} ${version.split(".")[0] ?? version}`;
    byMajor.set(label, (byMajor.get(label) ?? 0) + row.sessions);
  }
  const total = [...byMajor.values()].reduce((sum, value) => sum + value, 0);
  return [...byMajor.entries()]
    .map(([version, sessions]) => ({
      version,
      sessions,
      share: total > 0 ? sessions / total : 0,
    }))
    .sort((a, b) => b.sessions - a.sessions);
}

export async function getTrafficAudience(filters: TrafficFilters) {
  const { scope } = await loadTrafficScope(filters);

  const [
    countries,
    regions,
    cities,
    localities,
    locatedSessions,
    deviceTypes,
    operatingSystems,
    osVersions,
    models,
    browsers,
    connections,
    channels,
    referrers,
    campaigns,
    pages,
    internationalCities,
  ] = await Promise.all([
    dal.breakdown(scope, { country: "geo.countryCode" }, { limit: 50 }),
    dal.breakdown(
      scope,
      { region: "geo.region", country: "geo.countryCode" },
      { limit: 20 },
    ),
    dal.breakdown(
      scope,
      { city: "geo.city", region: "geo.region", country: "geo.countryCode" },
      { limit: 30 },
    ),
    dal.getLocalities(scope, 25),
    dal.countLocatedSessions(scope),
    dal.breakdown(scope, { type: "device.type" }, { limit: 5 }),
    dal.breakdown(scope, { os: "device.os" }, { limit: 10 }),
    dal.breakdown(
      scope,
      { os: "device.os", version: "device.osVersion" },
      {
        limit: 300,
        match: { "device.os": { $in: ["iOS", "iPadOS", "Android"] } },
      },
    ),
    dal.breakdown(
      scope,
      { vendor: "device.vendor", model: "device.model", os: "device.os" },
      { limit: 25, match: { "device.type": { $in: ["mobile", "tablet"] } } },
    ),
    dal.breakdown(scope, { browser: "device.browser" }, { limit: 8 }),
    dal.breakdown(scope, { connection: "device.connection" }, { limit: 6 }),
    dal.breakdown(scope, { channel: "channel" }, { limit: 6 }),
    dal.breakdown(
      scope,
      { host: "referrerHost" },
      { limit: 12, match: { referrerHost: { $ne: null } } },
    ),
    dal.breakdown(
      scope,
      { source: "utmSource", medium: "utmMedium", campaign: "utmCampaign" },
      { limit: 12, match: { channel: "campaign" } },
    ),
    dal.getPages(scope, 25),
    dal.breakdown(
      scope,
      { city: "geo.city", region: "geo.region", country: "geo.countryCode" },
      { limit: 25, match: { "geo.countryCode": { $nin: ["IN", null] } } },
    ),
  ]);

  const flow = await dal.getEntrancesAndExits(
    scope,
    pages.map((page) => page.path),
  );

  const handheld = deviceTypes
    .filter((row) => row.key.type === "mobile" || row.key.type === "tablet")
    .reduce((sum, row) => sum + row.sessions, 0);
  const iosSessions = operatingSystems
    .filter((row) => row.key.os === "iOS" || row.key.os === "iPadOS")
    .reduce((sum, row) => sum + row.sessions, 0);
  const androidSessions =
    operatingSystems.find((row) => row.key.os === "Android")?.sessions ?? 0;

  return {
    countries: countries.map((row) =>
      toRow(row, countryLabel(row.key.country), null, {
        key: "country",
        value: row.key.country,
      }),
    ),
    regions: regions.map((row) =>
      toRow(row, row.key.region, joinKnown(countryLabel(row.key.country)), {
        key: "region",
        value: row.key.region,
      }),
    ),
    cities: cities.map((row) =>
      toRow(row, row.key.city, joinKnown(row.key.region, row.key.country), {
        key: "city",
        value: row.key.city,
      }),
    ),
    internationalCities: internationalCities.map((row) =>
      toRow(
        row,
        row.key.city,
        joinKnown(row.key.region, countryLabel(row.key.country)),
        { key: "city", value: row.key.city },
      ),
    ),
    localities: localities.map((row) =>
      toRow(row, row.key.locality, joinKnown(row.key.city, row.key.region)),
    ),
    locatedSessions,
    deviceTypes: deviceTypes.map((row) =>
      toRow(row, DEVICE_LABELS[row.key.type] ?? row.key.type, null, {
        key: "device",
        value: row.key.type,
      }),
    ),
    operatingSystems: operatingSystems.map((row) =>
      toRow(row, row.key.os, null, { key: "os", value: row.key.os }),
    ),
    models: models.map((row) =>
      toRow(
        row,
        row.key.model === "Unknown"
          ? `${known(row.key.vendor) ?? "Unknown"} device`
          : row.key.model,
        joinKnown(row.key.vendor, row.key.os),
      ),
    ),
    browsers: browsers.map((row) => toRow(row, row.key.browser)),
    connections: connections.map((row) =>
      toRow(
        row,
        row.key.connection === "Unknown"
          ? "Not reported (Safari, Firefox)"
          : row.key.connection.toUpperCase(),
      ),
    ),
    app: {
      handheldSessions: handheld,
      iosSessions,
      androidSessions,
      iosVersions: collapseMajorVersions(osVersions, ["iOS", "iPadOS"]).slice(
        0,
        8,
      ),
      androidVersions: collapseMajorVersions(osVersions, ["Android"]).slice(
        0,
        8,
      ),
    },
    channels: channels.map((row) =>
      toRow(row, CHANNEL_LABELS[row.key.channel] ?? row.key.channel, null, {
        key: "channel",
        value: row.key.channel,
      }),
    ),
    referrers: referrers.map((row) => toRow(row, row.key.host)),
    campaigns: campaigns.map((row) =>
      toRow(
        row,
        row.key.campaign === "Unknown"
          ? "(no campaign name)"
          : row.key.campaign,
        joinKnown(row.key.source, row.key.medium),
      ),
    ),
    pages: pages.map((page) => {
      const { entrances, exits } = flow.get(page.path) ?? {
        entrances: 0,
        exits: 0,
      };
      return {
        ...page,
        avgEngagedSeconds:
          page.avgEngagedMs === null
            ? null
            : Math.round(page.avgEngagedMs / 1000),
        entrances,
        exitRate: share(exits, page.views),
      };
    }),
  };
}

// ---------------------------------------------------------------------------
// Funnel
// ---------------------------------------------------------------------------

export async function getTrafficFunnel(filters: TrafficFilters) {
  const { scope, previous } = await loadTrafficScope(filters);
  const [totals, previousTotals, byCity, byDevice, byChannel, byOs, byEntry] =
    await Promise.all([
      dal.getTotals(scope),
      dal.getTotals(previous),
      dal.breakdown(
        scope,
        { city: "geo.city", region: "geo.region" },
        { limit: 15 },
      ),
      dal.breakdown(scope, { type: "device.type" }, { limit: 5 }),
      dal.breakdown(scope, { channel: "channel" }, { limit: 6 }),
      dal.breakdown(scope, { os: "device.os" }, { limit: 8 }),
      dal.breakdown(scope, { path: "entryPath" }, { limit: 10 }),
    ]);

  const steps = (t: typeof totals) => [
    { key: "visits", label: "Visited the site", value: t.sessions },
    { key: "searched", label: "Searched or filtered", value: t.searched },
    {
      key: "profile",
      label: "Opened a photographer profile",
      value: t.viewedProfile,
    },
    { key: "intent", label: "Tapped Call or Email", value: t.contactIntent },
    {
      key: "contacted",
      label: "Got the contact (signed in)",
      value: t.contacted,
    },
  ];

  return {
    steps: steps(totals),
    previousSteps: steps(previousTotals),
    signedUp: totals.signedUp,
    previousSignedUp: previousTotals.signedUp,
    gatedSessions: Math.max(0, totals.contactIntent - totals.contacted),
    byCity: byCity.map((row) =>
      toRow(row, row.key.city, known(row.key.region) ?? null, {
        key: "city",
        value: row.key.city,
      }),
    ),
    byDevice: byDevice.map((row) =>
      toRow(row, DEVICE_LABELS[row.key.type] ?? row.key.type, null, {
        key: "device",
        value: row.key.type,
      }),
    ),
    byChannel: byChannel.map((row) =>
      toRow(row, CHANNEL_LABELS[row.key.channel] ?? row.key.channel, null, {
        key: "channel",
        value: row.key.channel,
      }),
    ),
    byOs: byOs.map((row) =>
      toRow(row, row.key.os, null, { key: "os", value: row.key.os }),
    ),
    byEntry: byEntry.map((row) => toRow(row, row.key.path)),
  };
}

// ---------------------------------------------------------------------------
// Search demand
// ---------------------------------------------------------------------------

export async function getTrafficSearch(filters: TrafficFilters) {
  const { scope, previous, bucket } = await loadTrafficScope(filters);
  const [
    summary,
    previousSummary,
    terms,
    locations,
    specialities,
    zeroResults,
    series,
    supplyByCity,
    supplyBySpeciality,
  ] = await Promise.all([
    dal.getSearchSummary(scope),
    dal.getSearchSummary(previous),
    dal.getSearchBreakdown(scope, "query", 25),
    dal.getSearchBreakdown(scope, "location", 25),
    dal.getSearchBreakdown(scope, "specialities", 25),
    dal.getZeroResultSearches(scope, 25),
    dal.getSearchSeries(scope, bucket),
    dal.getSupplyByCity(),
    dal.getSupplyBySpeciality(),
  ]);

  return {
    bucket,
    summary,
    previousSummary,
    series: fillSeries(series, scope, bucket, {
      searches: 0,
      zeroResults: 0,
    }).map((point) => ({
      date: chartDate(point.bucket),
      searches: point.searches,
      zeroResults: point.zeroResults,
    })),
    terms,
    locations: locations.map((row) => {
      const supply = row.key ? (supplyByCity.get(row.key) ?? 0) : null;
      return {
        ...row,
        label: row.key ?? "Any city",
        supply,
        searchesPerPhotographer:
          supply === null ? null : supply > 0 ? row.searches / supply : null,
      };
    }),
    specialities: specialities.map((row) => {
      const supply = row.key ? supplyBySpeciality.get(row.key) : undefined;
      return {
        ...row,
        label: supply?.name ?? row.key ?? "Unknown",
        supply: supply?.photographers ?? 0,
        searchesPerPhotographer:
          supply && supply.photographers > 0
            ? row.searches / supply.photographers
            : null,
      };
    }),
    zeroResults: zeroResults.map((event) => ({
      id: event._id,
      createdAt: event.createdAt.toISOString(),
      query: event.search?.query ?? null,
      location: event.search?.location ?? null,
      specialities: (event.search?.specialities ?? []).map(
        (slug) => supplyBySpeciality.get(slug)?.name ?? slug,
      ),
      experience: event.search?.experience ?? null,
      visitorCity: event.city,
      deviceType: event.deviceType,
    })),
  };
}

// ---------------------------------------------------------------------------
// Speed
// ---------------------------------------------------------------------------

export type VitalRating = "good" | "needs-improvement" | "poor";

export function rateVital(
  name: VitalName,
  value: number | null,
): VitalRating | null {
  if (value === null) return null;
  const [good, poor] = VITAL_THRESHOLDS[name];
  return value <= good ? "good" : value <= poor ? "needs-improvement" : "poor";
}

export async function getTrafficSpeed(filters: TrafficFilters) {
  const { scope, previous } = await loadTrafficScope(filters);
  const [
    summary,
    previousSummary,
    byDevice,
    byConnection,
    byCity,
    byPage,
    byOs,
  ] = await Promise.all([
    dal.getVitalsSummary(scope),
    dal.getVitalsSummary(previous),
    dal.getVitalsBreakdown(scope, "deviceType", 5),
    dal.getVitalsBreakdown(scope, "connection", 6),
    dal.getVitalsBreakdown(scope, "city", 15),
    dal.getVitalsBreakdown(scope, "path", 15),
    dal.getVitalsBreakdown(scope, "os", 8),
  ]);

  const label = (rows: VitalsRow[], names: Record<string, string> = {}) =>
    rows.map((row) => ({ ...row, label: names[row.key] ?? row.key }));

  return {
    summary,
    previousSummary,
    byDevice: label(byDevice, DEVICE_LABELS),
    byConnection: label(byConnection, {
      Unknown: "Not reported (Safari, Firefox)",
    }),
    byCity: label(byCity),
    byPage: label(byPage),
    byOs: label(byOs),
  };
}

// ---------------------------------------------------------------------------
// Retention
// ---------------------------------------------------------------------------

const COHORT_WEEKS = 8;
const WEEK = 7 * DAY;

/**
 * Weekly cohorts of new visitors for the 8 weeks up to the end of the
 * selected range, with the share that came back in each following week.
 */
export async function getTrafficRetention(filters: TrafficFilters) {
  const { scope } = await loadTrafficScope(filters);
  const until = scope.window.until;
  // Monday 00:00 India time of the week containing `until`.
  const untilMidnight = istMidnight(until);
  const weekday =
    (new Date(untilMidnight.getTime() + IST_OFFSET).getUTCDay() + 6) % 7;
  const lastWeekStart = untilMidnight.getTime() - weekday * DAY;
  const firstWeekStart = lastWeekStart - (COHORT_WEEKS - 1) * WEEK;

  const visitors = await dal.getCohortVisitors({
    window: { since: new Date(firstWeekStart), until },
    segment: scope.segment,
  });

  const weekIndex = (date: Date) =>
    Math.round((date.getTime() - firstWeekStart) / WEEK);

  const cohorts = Array.from({ length: COHORT_WEEKS }, (_, index) => ({
    weekStart: new Date(
      firstWeekStart + index * WEEK + IST_OFFSET,
    ).toISOString(),
    size: 0,
    returned: Array.from({ length: COHORT_WEEKS - index }, () => 0),
  }));

  for (const visitor of visitors) {
    const first = weekIndex(visitor.firstWeek);
    const cohort = cohorts[first];
    if (!cohort) continue;
    cohort.size += 1;
    for (const week of visitor.weeks) {
      const offset = weekIndex(week) - first;
      if (offset >= 0 && offset < cohort.returned.length) {
        cohort.returned[offset] = (cohort.returned[offset] ?? 0) + 1;
      }
    }
  }

  const rows = cohorts.map((cohort) => ({
    weekStart: cohort.weekStart,
    size: cohort.size,
    retention: cohort.returned.map((count, offset) =>
      offset === 0 ? 1 : cohort.size > 0 ? count / cohort.size : null,
    ),
  }));

  // Average return rate per week offset, weighted by cohort size.
  const averages = Array.from({ length: COHORT_WEEKS }, (_, offset) => {
    let returned = 0;
    let size = 0;
    for (const cohort of cohorts) {
      if (offset < cohort.returned.length && cohort.size > 0) {
        returned += cohort.returned[offset] ?? 0;
        size += cohort.size;
      }
    }
    return size > 0 ? returned / size : null;
  });

  return { rows, averages, weeks: COHORT_WEEKS };
}

// ---------------------------------------------------------------------------
// Live
// ---------------------------------------------------------------------------

const ACTIVE_WINDOW_MS = 5 * 60 * 1000;

export async function getTrafficLive() {
  const now = new Date();
  const [active, perMinute] = await Promise.all([
    dal.getActiveSessions(new Date(now.getTime() - ACTIVE_WINDOW_MS), 25),
    dal.getPageviewsPerMinute(new Date(now.getTime() - 30 * 60 * 1000)),
  ]);

  const currentMinute = Math.floor(now.getTime() / 60000) * 60000;
  const minutes = Array.from({ length: 30 }, (_, index) => {
    const minute = currentMinute - (29 - index) * 60000;
    return perMinute.find((row) => row.minute.getTime() === minute)?.views ?? 0;
  });

  return {
    generatedAt: now.toISOString(),
    activeVisitors: active.count,
    pageviewsPerMinute: minutes,
    pages: active.pages.map((row) => ({
      path: row._id,
      sessions: row.sessions,
    })),
    sessions: active.sessions.map((session) => ({
      id: session._id,
      city: session.geo?.city ?? null,
      region: session.geo?.region ?? null,
      countryCode: session.geo?.countryCode ?? null,
      locality: session.locality?.locality ?? null,
      deviceType: session.device?.type ?? null,
      model: session.device?.model ?? null,
      os: [session.device?.os, session.device?.osVersion?.split(".")[0]]
        .filter(Boolean)
        .join(" "),
      browser: session.device?.browser ?? null,
      page: session.exitPath,
      pageviews: session.pageviews,
      channel: CHANNEL_LABELS[session.channel] ?? session.channel,
      referrerHost: session.referrerHost,
      signedIn: Boolean(session.userId),
      startedAt: session.startedAt.toISOString(),
      lastSeenAt: session.lastSeenAt.toISOString(),
    })),
  };
}

export type TrafficLive = Awaited<ReturnType<typeof getTrafficLive>>;
export type TrafficOverview = Awaited<ReturnType<typeof getTrafficOverview>>;
export type TrafficAudience = Awaited<ReturnType<typeof getTrafficAudience>>;
export type TrafficFunnel = Awaited<ReturnType<typeof getTrafficFunnel>>;
export type TrafficSearch = Awaited<ReturnType<typeof getTrafficSearch>>;
export type TrafficSpeed = Awaited<ReturnType<typeof getTrafficSpeed>>;
export type TrafficRetention = Awaited<ReturnType<typeof getTrafficRetention>>;
