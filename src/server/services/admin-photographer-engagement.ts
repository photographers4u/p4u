import "server-only";

import type { TrafficFilters } from "@/lib/traffic-filters";
import { photographerEngagementDal as dal } from "@/server/db/dal/photographer-engagement-report";
import type { TrafficBucket } from "@/server/db/dal/site-analytics-report";
import {
  CHANNEL_LABELS,
  DEVICE_LABELS,
  loadTrafficScope,
} from "@/server/services/admin-site-analytics";

export const LEADERBOARD_SORTS = [
  "views",
  "visitors",
  "contacts",
  "enquiries",
  "landing",
  "booked",
] as const;
export type LeaderboardSort = (typeof LEADERBOARD_SORTS)[number];

const share = (part: number, total: number) =>
  total > 0 ? part / total : null;

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const IST_OFFSET = 5.5 * HOUR;

function istMidnight(date: Date) {
  const shifted = date.getTime() + IST_OFFSET;
  return new Date(shifted - (shifted % DAY) - IST_OFFSET);
}

export type EngagementRow = {
  photographerId: string;
  name: string;
  slug: string | null;
  city: string | null;
  isPublished: boolean;
  /** Profile views by real people (browser-reported). */
  views: number;
  visitors: number;
  /** Server-counted profile loads (older method, bots excluded since Dec 2026). */
  legacyViews: number;
  avgSecondsOnProfile: number | null;
  contactClicks: number;
  calls: number;
  emails: number;
  gated: number;
  contactRate: number | null;
  /** Enquiries through the profile's enquiry form. */
  profileEnquiries: number;
  /** Signed-in Call taps logged as leads. */
  callLeads: number;
  /** Profile form + call leads: enquiries P4U delivered. */
  p4uEnquiries: number;
  landingVisits: number;
  landingEnquiries: number;
  landingConversion: number | null;
  totalEnquiries: number;
  booked: number;
  /** P4U enquiries per 100 unique profile visitors. */
  enquiryRate: number | null;
};

type Inputs = Awaited<ReturnType<typeof loadInputs>>;

async function loadInputs(filters: TrafficFilters, photographerIds?: string[]) {
  const { scope } = await loadTrafficScope(filters);
  const window = scope.window;

  const [viewStats, legacy] = await Promise.all([
    dal.getViewStats(scope, photographerIds),
    dal.getLegacyViews(window, photographerIds),
  ]);

  // Photographers to report: everyone with views, contacts or legacy views,
  // plus everyone whose studio got enquiries or booking-page visits.
  let photographers = photographerIds
    ? await dal.getPhotographers({ _id: { $in: photographerIds } })
    : null;
  let studios: Awaited<ReturnType<typeof dal.getStudiosByOwner>>;
  let enquiries: Awaited<ReturnType<typeof dal.getEnquiryStats>>;
  let landing: Map<string, number>;

  if (photographers) {
    studios = await dal.getStudiosByOwner(photographers.map((p) => p.userId));
    const studioIds = studios.map((studio) => studio._id);
    [enquiries, landing] = await Promise.all([
      dal.getEnquiryStats(window, studioIds),
      dal.getLandingVisitTotals(window, studioIds),
    ]);
  } else {
    [enquiries, landing] = await Promise.all([
      dal.getEnquiryStats(window),
      dal.getLandingVisitTotals(window),
    ]);
    const studioIds = [
      ...new Set([...enquiries.map((row) => row.studioId), ...landing.keys()]),
    ];
    const studiosWithLeads = await dal.getStudiosById(studioIds);
    const ownerIds = studiosWithLeads.map((studio) => studio.ownerId);
    const ids = [
      ...new Set([
        ...viewStats.map((row) => row.photographerId),
        ...legacy.keys(),
      ]),
    ];
    photographers = await dal.getPhotographers({
      $or: [{ _id: { $in: ids } }, { userId: { $in: ownerIds } }],
    });
    studios = await dal.getStudiosByOwner(photographers.map((p) => p.userId));
  }

  const paths = [...new Set(viewStats.flatMap((row) => row.paths))];
  const timeOnPaths = await dal.getTimeOnPaths(window, paths);

  return {
    scope,
    viewStats,
    legacy,
    photographers,
    studios,
    enquiries,
    landing,
    timeOnPaths,
  };
}

function buildRows(inputs: Inputs): EngagementRow[] {
  const views = new Map(
    inputs.viewStats.map((row) => [row.photographerId, row]),
  );
  const studioByOwner = new Map(
    inputs.studios.map((studio) => [studio.ownerId, studio]),
  );
  const enquiriesByStudio = new Map(
    inputs.enquiries.map((row) => [row.studioId, row]),
  );

  return inputs.photographers.map((photographer) => {
    const stats = views.get(photographer._id);
    const studio = studioByOwner.get(photographer.userId);
    const enquiry = studio ? enquiriesByStudio.get(studio._id) : undefined;
    const landingVisits = studio ? (inputs.landing.get(studio._id) ?? 0) : 0;

    let ms = 0;
    let samples = 0;
    for (const path of stats?.paths ?? []) {
      const time = inputs.timeOnPaths.get(path);
      if (time) {
        ms += time.ms;
        samples += time.n;
      }
    }

    const p4uEnquiries =
      (enquiry?.profileForm ?? 0) + (enquiry?.profileCall ?? 0);
    const visitors = stats?.visitors ?? 0;

    return {
      photographerId: photographer._id,
      name: photographer.name ?? "Untitled profile",
      slug: photographer.slug,
      city: photographer.locationCity,
      isPublished: photographer.isPublished,
      views: stats?.views ?? 0,
      visitors,
      legacyViews: inputs.legacy.get(photographer._id) ?? 0,
      avgSecondsOnProfile: samples > 0 ? Math.round(ms / samples / 1000) : null,
      contactClicks: stats?.contactClicks ?? 0,
      calls: stats?.calls ?? 0,
      emails: stats?.emails ?? 0,
      gated: stats?.gated ?? 0,
      contactRate: share(stats?.contactVisitors ?? 0, visitors),
      profileEnquiries: enquiry?.profileForm ?? 0,
      callLeads: enquiry?.profileCall ?? 0,
      p4uEnquiries,
      landingVisits,
      landingEnquiries: enquiry?.landing ?? 0,
      landingConversion: share(enquiry?.landing ?? 0, landingVisits),
      totalEnquiries: enquiry?.total ?? 0,
      booked: enquiry?.booked ?? 0,
      enquiryRate: share(p4uEnquiries, visitors),
    };
  });
}

const SORT_KEYS: Record<LeaderboardSort, (row: EngagementRow) => number> = {
  views: (row) => row.views * 1e6 + row.legacyViews,
  visitors: (row) => row.visitors,
  contacts: (row) => row.contactClicks,
  enquiries: (row) => row.p4uEnquiries,
  landing: (row) => row.landingVisits,
  booked: (row) => row.booked,
};

export async function getPhotographerLeaderboard(
  filters: TrafficFilters,
  {
    sort,
    query,
    limit = 50,
  }: { sort: LeaderboardSort; query: string; limit?: number },
) {
  const inputs = await loadInputs(filters);
  const all = buildRows(inputs);
  const needle = query.trim().toLowerCase();
  const matching = needle
    ? all.filter(
        (row) =>
          row.name.toLowerCase().includes(needle) ||
          row.city?.toLowerCase().includes(needle) ||
          row.slug?.toLowerCase().includes(needle),
      )
    : all;
  const key = SORT_KEYS[sort];
  const rows = [...matching]
    .sort((a, b) => key(b) - key(a) || b.views - a.views)
    .slice(0, limit);

  const sum = (pick: (row: EngagementRow) => number) =>
    all.reduce((total, row) => total + pick(row), 0);
  const publishedCount = await dal.countPublished();
  const viewedPublished = all.filter(
    (row) => row.isPublished && row.views > 0,
  ).length;

  return {
    rows,
    matchingCount: matching.length,
    totals: {
      views: sum((row) => row.views),
      visitors: sum((row) => row.visitors),
      legacyViews: sum((row) => row.legacyViews),
      contactClicks: sum((row) => row.contactClicks),
      gated: sum((row) => row.gated),
      p4uEnquiries: sum((row) => row.p4uEnquiries),
      landingVisits: sum((row) => row.landingVisits),
      landingEnquiries: sum((row) => row.landingEnquiries),
      booked: sum((row) => row.booked),
      photographersViewed: all.filter((row) => row.views > 0).length,
      publishedCount,
      publishedWithoutViews: Math.max(0, publishedCount - viewedPublished),
    },
  };
}

/** Engagement rows for just these photographers (for the admin list). */
export async function getEngagementForPhotographers(
  photographerIds: string[],
  filters: TrafficFilters,
) {
  if (photographerIds.length === 0) return [];
  return buildRows(await loadInputs(filters, photographerIds));
}

/** Photographer names for the picker. */
export async function getPhotographerOptions() {
  const rows = await dal.getPhotographers({});
  return rows
    .map((row) => ({
      id: row._id,
      name: row.name ?? "Untitled profile",
      city: row.locationCity,
      isPublished: row.isPublished,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

// ---------------------------------------------------------------------------
// One photographer
// ---------------------------------------------------------------------------

const ENQUIRY_CHANNEL_LABELS: Record<string, string> = {
  p4u_profile: "P4U profile enquiry form",
  p4u_call: "P4U profile Call tap (signed in)",
  landing_page: "Booking page (/book)",
  manual: "Added by the studio",
};

const ENQUIRY_STATUS_LABELS: Record<string, string> = {
  new: "New",
  proposal_sent: "Proposal sent",
  following_up: "Following up",
  booked: "Booked",
  lost: "Lost",
};

function chartDate(bucket: Date) {
  return new Date(bucket.getTime() + IST_OFFSET).toISOString();
}

function fill(
  scope: { window: { since: Date; until: Date } },
  bucket: TrafficBucket,
  rows: { bucket: Date; values: Record<string, number> }[],
  keys: string[],
) {
  const byTime = new Map<number, Record<string, number>>();
  for (const row of rows) {
    const current = byTime.get(row.bucket.getTime()) ?? {};
    for (const [key, value] of Object.entries(row.values)) {
      current[key] = (current[key] ?? 0) + value;
    }
    byTime.set(row.bucket.getTime(), current);
  }
  const empty = Object.fromEntries(keys.map((key) => [key, 0]));
  if (bucket === "week") {
    return [...byTime.entries()]
      .sort(([a], [b]) => a - b)
      .map(([time, values]) => ({
        date: chartDate(new Date(time)),
        ...empty,
        ...values,
      }));
  }
  const step = bucket === "hour" ? HOUR : DAY;
  const start =
    bucket === "hour"
      ? Math.floor(scope.window.since.getTime() / HOUR) * HOUR
      : istMidnight(scope.window.since).getTime();
  const points = [];
  for (let time = start; time < scope.window.until.getTime(); time += step) {
    points.push({
      date: chartDate(new Date(time)),
      ...empty,
      ...byTime.get(time),
    });
  }
  return points;
}

const countryNames = new Intl.DisplayNames(["en"], { type: "region" });
function countryLabel(code: string) {
  if (code === "Unknown" || code.length !== 2) return code;
  try {
    return countryNames.of(code) ?? code;
  } catch {
    return code;
  }
}

export async function getPhotographerEngagement(
  filters: TrafficFilters,
  photographerId: string,
) {
  const { scope, previous, bucket } = await loadTrafficScope(filters);
  // This period and the previous one of the same length, for the changes.
  const [current, priorInputs] = await Promise.all([
    loadInputs(filters, [photographerId]),
    loadPreviousInputs(previous, photographerId),
  ]);

  const row = buildRows(current)[0];
  if (!row) return null;
  const prior = buildRows(priorInputs)[0] ?? null;

  const studio = current.studios[0] ?? null;
  const window = scope.window;
  const landingSlug = studio?.landingPage?.slug;

  const [
    eventSeries,
    enquirySeries,
    cities,
    countries,
    devices,
    operatingSystems,
    channels,
    referrers,
    entryPaths,
    byChannel,
    byStatus,
    bySource,
    byShootType,
    recent,
    landingSources,
    landingCities,
    landingDevices,
  ] = await Promise.all([
    dal.getEventSeries(scope, photographerId, bucket),
    studio ? dal.getEnquirySeries(window, studio._id, bucket) : [],
    dal.getViewerBreakdown(scope, photographerId, "city", 12),
    dal.getViewerBreakdown(scope, photographerId, "countryCode", 8),
    dal.getViewerBreakdown(scope, photographerId, "deviceType", 4),
    dal.getViewerBreakdown(scope, photographerId, "os", 6),
    dal.getViewerBreakdown(scope, photographerId, "channel", 6),
    dal.getViewerBreakdown(scope, photographerId, "referrerHost", 8),
    dal.getEntryPaths(scope, photographerId),
    studio ? dal.getEnquiryBreakdown(window, studio._id, "channel") : [],
    studio ? dal.getEnquiryBreakdown(window, studio._id, "status") : [],
    studio ? dal.getEnquiryBreakdown(window, studio._id, "source") : [],
    studio ? dal.getEnquiryBreakdown(window, studio._id, "shootType") : [],
    studio ? dal.getRecentEnquiries(window, studio._id, 25) : [],
    studio ? dal.getLandingVisitBreakdown(window, studio._id) : [],
    landingSlug
      ? dal.getLandingAudience(window, `/book/${landingSlug}`, "city")
      : [],
    landingSlug
      ? dal.getLandingAudience(window, `/book/${landingSlug}`, "deviceType")
      : [],
  ]);

  return {
    row,
    previous: prior,
    studio: studio
      ? {
          name: studio.name,
          landingSlug: landingSlug ?? null,
        }
      : null,
    bucket,
    series: fill(
      scope,
      bucket,
      [
        ...eventSeries.map((point) => ({
          bucket: point.bucket,
          values: { views: point.views, contacts: point.contacts },
        })),
        ...enquirySeries.map((point) => ({
          bucket: point.bucket,
          values: { enquiries: point.enquiries },
        })),
      ],
      ["views", "contacts", "enquiries"],
    ),
    viewers: {
      cities: cities.map((item) => ({ ...item, label: item.key })),
      countries: countries.map((item) => ({
        ...item,
        label: countryLabel(item.key),
      })),
      devices: devices.map((item) => ({
        ...item,
        label: DEVICE_LABELS[item.key] ?? item.key,
      })),
      operatingSystems: operatingSystems.map((item) => ({
        ...item,
        label: item.key,
      })),
      channels: channels.map((item) => ({
        ...item,
        label: CHANNEL_LABELS[item.key] ?? item.key,
      })),
      referrers: referrers
        .filter((item) => item.key !== "Unknown")
        .map((item) => ({ ...item, label: item.key })),
      entryPaths: entryPaths.map((item) => ({
        path: item._id,
        sessions: item.sessions,
      })),
    },
    enquiries: {
      byChannel: byChannel.map((item) => ({
        label:
          ENQUIRY_CHANNEL_LABELS[item._id ?? "manual"] ?? item._id ?? "Unknown",
        count: item.count,
      })),
      byStatus: byStatus.map((item) => ({
        label: ENQUIRY_STATUS_LABELS[item._id ?? ""] ?? item._id ?? "Unknown",
        count: item.count,
      })),
      bySource: bySource.map((item) => ({
        label: item._id ?? "Unknown",
        count: item.count,
      })),
      byShootType: byShootType.map((item) => ({
        label: item._id ?? "Not specified",
        count: item.count,
      })),
      recent: recent.map((enquiry) => ({
        id: enquiry._id,
        name: enquiry.name,
        receivedAt: enquiry.receivedAt.toISOString(),
        shootType: enquiry.shootType,
        eventDate: enquiry.eventDate?.toISOString() ?? null,
        venue: enquiry.venue,
        budget: enquiry.budget,
        source: enquiry.source,
        channel:
          ENQUIRY_CHANNEL_LABELS[enquiry.channel ?? "manual"] ??
          enquiry.channel ??
          "Added by the studio",
        status: ENQUIRY_STATUS_LABELS[enquiry.status] ?? enquiry.status,
        campaign: enquiry.campaign ?? null,
      })),
    },
    landing: {
      sources: landingSources.map((item) => ({
        label: item._id.campaign
          ? `${item._id.source} · ${item._id.campaign}`
          : item._id.source,
        visits: item.visits,
      })),
      cities: landingCities.map((item) => ({
        label: item._id ?? "Unknown",
        views: item.views,
      })),
      devices: landingDevices.map((item) => ({
        label: DEVICE_LABELS[item._id ?? ""] ?? item._id ?? "Unknown",
        views: item.views,
      })),
    },
  };
}

async function loadPreviousInputs(
  previous: Awaited<ReturnType<typeof loadTrafficScope>>["previous"],
  photographerId: string,
) {
  const window = previous.window;
  const [viewStats, legacy, photographers] = await Promise.all([
    dal.getViewStats(previous, [photographerId]),
    dal.getLegacyViews(window, [photographerId]),
    dal.getPhotographers({ _id: photographerId }),
  ]);
  const studios = await dal.getStudiosByOwner(
    photographers.map((p) => p.userId),
  );
  const studioIds = studios.map((studio) => studio._id);
  const [enquiries, landing] = await Promise.all([
    dal.getEnquiryStats(window, studioIds),
    dal.getLandingVisitTotals(window, studioIds),
  ]);
  const paths = [...new Set(viewStats.flatMap((row) => row.paths))];
  const timeOnPaths = await dal.getTimeOnPaths(window, paths);
  return {
    scope: previous,
    viewStats,
    legacy,
    photographers,
    studios,
    enquiries,
    landing,
    timeOnPaths,
  };
}

export type PhotographerLeaderboard = Awaited<
  ReturnType<typeof getPhotographerLeaderboard>
>;
export type PhotographerEngagement = NonNullable<
  Awaited<ReturnType<typeof getPhotographerEngagement>>
>;
