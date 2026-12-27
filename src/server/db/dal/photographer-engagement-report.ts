import "server-only";

import type { Document } from "mongodb";
import { collections } from "@/server/db";
import type { AnalyticsWindow } from "@/server/db/dal/admin-analytics";
import {
  TRAFFIC_TIMEZONE,
  type TrafficBucket,
  type TrafficScope,
} from "@/server/db/dal/site-analytics-report";

/**
 * Photographer engagement for the admin dashboard.
 *
 * Profile views and Call/Email taps come from the website's own analytics
 * (`site_event`): sent by the visitor's browser, so crawlers, link previews,
 * prefetches and the photographer's own visits don't count, and each view is
 * tied to a visit (location, device, source). Enquiries and booking-page
 * visits come from P4U Studio (`studio_enquiry`, `studio_landing_visit`).
 */

const FLAT_FIELDS = {
  country: "countryCode",
  region: "region",
  city: "city",
  device: "deviceType",
  os: "os",
  channel: "channel",
} as const;

function eventMatch(scope: TrafficScope, extra: Document = {}) {
  const match: Document = {
    createdAt: { $gte: scope.window.since, $lt: scope.window.until },
    photographerId: { $type: "string" },
    ...(scope.excludedVisitorIds?.length
      ? { visitorId: { $nin: scope.excludedVisitorIds } }
      : {}),
    ...extra,
  };
  for (const [key, raw] of Object.entries(scope.segment)) {
    if (!raw) continue;
    const field = FLAT_FIELDS[key as keyof typeof FLAT_FIELDS];
    const negate = raw.startsWith("!");
    const value = negate ? raw.slice(1) : raw;
    const target = value === "Unknown" ? null : value;
    match[field] = negate ? { $nin: [target, null] } : target;
  }
  return match;
}

const isView = { $eq: ["$type", "profile_view"] };
const isContact = { $eq: ["$type", "contact_click"] };
const countIf = (condition: Document) => ({
  $sum: { $cond: [condition, 1, 0] },
});

export type PhotographerViewStats = {
  photographerId: string;
  views: number;
  visitors: number;
  sessions: number;
  contactClicks: number;
  calls: number;
  emails: number;
  /** Taps by signed-out visitors, sent to sign in instead of the number. */
  gated: number;
  contactVisitors: number;
  paths: string[];
};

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

export const photographerEngagementDal = {
  /** Views and contact taps per photographer (optionally just some). */
  async getViewStats(
    scope: TrafficScope,
    photographerIds?: string[],
  ): Promise<PhotographerViewStats[]> {
    return collections.siteEvent
      .aggregate<PhotographerViewStats>([
        {
          $match: eventMatch(scope, {
            type: { $in: ["profile_view", "contact_click"] },
            ...(photographerIds
              ? { photographerId: { $in: photographerIds } }
              : {}),
          }),
        },
        {
          $group: {
            _id: "$photographerId",
            views: countIf(isView),
            visitorSet: {
              $addToSet: { $cond: [isView, "$visitorId", "$$REMOVE"] },
            },
            sessionSet: {
              $addToSet: { $cond: [isView, "$sessionId", "$$REMOVE"] },
            },
            contactClicks: countIf(isContact),
            calls: countIf({
              $and: [isContact, { $eq: ["$contact.method", "call"] }],
            }),
            emails: countIf({
              $and: [isContact, { $eq: ["$contact.method", "email"] }],
            }),
            gated: countIf({
              $and: [isContact, { $ne: ["$contact.signedIn", true] }],
            }),
            contactVisitorSet: {
              $addToSet: { $cond: [isContact, "$visitorId", "$$REMOVE"] },
            },
            pathSet: {
              $addToSet: { $cond: [isView, "$path", "$$REMOVE"] },
            },
          },
        },
        {
          $project: {
            _id: 0,
            photographerId: "$_id",
            views: 1,
            visitors: { $size: "$visitorSet" },
            sessions: { $size: "$sessionSet" },
            contactClicks: 1,
            calls: 1,
            emails: 1,
            gated: 1,
            contactVisitors: { $size: "$contactVisitorSet" },
            paths: "$pathSet",
          },
        },
      ])
      .toArray();
  },

  /** Average time a profile page stayed on screen, per path. */
  async getTimeOnPaths(window: AnalyticsWindow, paths: string[]) {
    if (paths.length === 0) return new Map<string, { ms: number; n: number }>();
    const rows = await collections.sitePageview
      .aggregate<{ _id: string; ms: number; n: number }>([
        {
          $match: {
            path: { $in: paths },
            createdAt: { $gte: window.since, $lt: window.until },
            engagedMs: { $type: "number" },
          },
        },
        {
          $group: { _id: "$path", ms: { $sum: "$engagedMs" }, n: { $sum: 1 } },
        },
      ])
      .toArray();
    return new Map(rows.map((row) => [row._id, { ms: row.ms, n: row.n }]));
  },

  /** Server-counted profile loads (the older method), per photographer. */
  async getLegacyViews(window: AnalyticsWindow, photographerIds?: string[]) {
    const rows = await collections.photographerEvent
      .aggregate<{ _id: string; views: number }>([
        {
          $match: {
            eventType: "view",
            createdAt: { $gte: window.since, $lt: window.until },
            ...(photographerIds
              ? { photographerId: { $in: photographerIds } }
              : {}),
          },
        },
        { $group: { _id: "$photographerId", views: { $sum: 1 } } },
      ])
      .toArray();
    return new Map(rows.map((row) => [row._id, row.views]));
  },

  /** Enquiries per studio, split by how they arrived. */
  async getEnquiryStats(window: AnalyticsWindow, studioIds?: string[]) {
    return collections.studioEnquiry
      .aggregate<{
        studioId: string;
        total: number;
        profileForm: number;
        profileCall: number;
        landing: number;
        manual: number;
        fromP4u: number;
        booked: number;
      }>([
        {
          $match: {
            receivedAt: { $gte: window.since, $lt: window.until },
            ...(studioIds ? { studioId: { $in: studioIds } } : {}),
          },
        },
        {
          $group: {
            _id: "$studioId",
            total: { $sum: 1 },
            profileForm: countIf({ $eq: ["$channel", "p4u_profile"] }),
            profileCall: countIf({ $eq: ["$channel", "p4u_call"] }),
            landing: countIf({ $eq: ["$channel", "landing_page"] }),
            manual: countIf({
              $in: [{ $ifNull: ["$channel", "manual"] }, ["manual"]],
            }),
            fromP4u: countIf({ $eq: ["$source", "p4u"] }),
            booked: countIf({ $eq: ["$status", "booked"] }),
          },
        },
        {
          $project: {
            _id: 0,
            studioId: "$_id",
            total: 1,
            profileForm: 1,
            profileCall: 1,
            landing: 1,
            manual: 1,
            fromP4u: 1,
            booked: 1,
          },
        },
      ])
      .toArray();
  },

  /** Booking page (/book/[slug]) visits per studio. */
  async getLandingVisitTotals(window: AnalyticsWindow, studioIds?: string[]) {
    const rows = await collections.studioLandingVisit
      .aggregate<{ _id: string; visits: number }>([
        {
          $match: {
            date: { $gte: dayStart(window.since), $lt: window.until },
            ...(studioIds ? { studioId: { $in: studioIds } } : {}),
          },
        },
        { $group: { _id: "$studioId", visits: { $sum: "$count" } } },
      ])
      .toArray();
    return new Map(rows.map((row) => [row._id, row.visits]));
  },

  async getPhotographers(filter: Document) {
    return collections.photographer
      .find(filter, {
        projection: {
          name: 1,
          slug: 1,
          locationCity: 1,
          userId: 1,
          isPublished: 1,
        },
      })
      .toArray();
  },

  async getStudiosByOwner(ownerIds: string[]) {
    if (ownerIds.length === 0) return [];
    return collections.studio
      .find(
        { ownerId: { $in: ownerIds } },
        { projection: { ownerId: 1, name: 1, landingPage: 1 } },
      )
      .toArray();
  },

  async getStudiosById(studioIds: string[]) {
    if (studioIds.length === 0) return [];
    return collections.studio
      .find(
        { _id: { $in: studioIds } },
        { projection: { ownerId: 1, name: 1, landingPage: 1 } },
      )
      .toArray();
  },

  async countPublished() {
    return collections.photographer.countDocuments({ isPublished: true });
  },

  // --- One photographer ------------------------------------------------------

  async getEventSeries(
    scope: TrafficScope,
    photographerId: string,
    bucket: TrafficBucket,
  ) {
    return collections.siteEvent
      .aggregate<{ bucket: Date; views: number; contacts: number }>([
        {
          $match: eventMatch(scope, {
            photographerId,
            type: { $in: ["profile_view", "contact_click"] },
          }),
        },
        {
          $group: {
            _id: truncate(bucket, "createdAt"),
            views: countIf(isView),
            contacts: countIf(isContact),
          },
        },
        { $sort: { _id: 1 } },
        { $project: { _id: 0, bucket: "$_id", views: 1, contacts: 1 } },
      ])
      .toArray();
  },

  async getEnquirySeries(
    window: AnalyticsWindow,
    studioId: string,
    bucket: TrafficBucket,
  ) {
    return collections.studioEnquiry
      .aggregate<{ bucket: Date; enquiries: number }>([
        {
          $match: {
            studioId,
            receivedAt: { $gte: window.since, $lt: window.until },
          },
        },
        {
          $group: {
            _id: truncate(bucket, "receivedAt"),
            enquiries: { $sum: 1 },
          },
        },
        { $sort: { _id: 1 } },
        { $project: { _id: 0, bucket: "$_id", enquiries: 1 } },
      ])
      .toArray();
  },

  /** Who viewed a profile, grouped by a visit field. */
  async getViewerBreakdown(
    scope: TrafficScope,
    photographerId: string,
    field:
      | "city"
      | "region"
      | "countryCode"
      | "deviceType"
      | "os"
      | "channel"
      | "referrerHost",
    limit: number,
  ) {
    return collections.siteEvent
      .aggregate<{
        key: string;
        views: number;
        visitors: number;
        contacts: number;
      }>([
        {
          $match: eventMatch(scope, {
            photographerId,
            type: { $in: ["profile_view", "contact_click"] },
          }),
        },
        {
          $group: {
            _id: { $ifNull: [`$${field}`, "Unknown"] },
            views: countIf(isView),
            visitorSet: {
              $addToSet: { $cond: [isView, "$visitorId", "$$REMOVE"] },
            },
            contacts: countIf(isContact),
          },
        },
        { $sort: { views: -1 } },
        { $limit: limit },
        {
          $project: {
            _id: 0,
            key: "$_id",
            views: 1,
            visitors: { $size: "$visitorSet" },
            contacts: 1,
          },
        },
      ])
      .toArray();
  },

  /** What the visit looked like before the profile: how they got there. */
  async getEntryPaths(scope: TrafficScope, photographerId: string) {
    const sessionIds = await collections.siteEvent.distinct("sessionId", {
      ...eventMatch(scope, { photographerId, type: "profile_view" }),
    });
    if (sessionIds.length === 0) return [];
    return collections.siteSession
      .aggregate<{ _id: string; sessions: number }>([
        { $match: { _id: { $in: sessionIds.slice(0, 5000) } } },
        { $group: { _id: "$entryPath", sessions: { $sum: 1 } } },
        { $sort: { sessions: -1 } },
        { $limit: 8 },
      ])
      .toArray();
  },

  async getEnquiryBreakdown(
    window: AnalyticsWindow,
    studioId: string,
    field: "channel" | "source" | "status" | "shootType",
  ) {
    return collections.studioEnquiry
      .aggregate<{ _id: string | null; count: number }>([
        {
          $match: {
            studioId,
            receivedAt: { $gte: window.since, $lt: window.until },
          },
        },
        {
          $group: {
            _id:
              field === "channel"
                ? { $ifNull: ["$channel", "manual"] }
                : `$${field}`,
            count: { $sum: 1 },
          },
        },
        { $sort: { count: -1 } },
      ])
      .toArray();
  },

  async getRecentEnquiries(
    window: AnalyticsWindow,
    studioId: string,
    limit: number,
  ) {
    return collections.studioEnquiry
      .find(
        { studioId, receivedAt: { $gte: window.since, $lt: window.until } },
        {
          projection: {
            name: 1,
            receivedAt: 1,
            shootType: 1,
            eventDate: 1,
            venue: 1,
            budget: 1,
            source: 1,
            channel: 1,
            status: 1,
            campaign: 1,
          },
          sort: { receivedAt: -1 },
          limit,
        },
      )
      .toArray();
  },

  async getLandingVisitBreakdown(window: AnalyticsWindow, studioId: string) {
    return collections.studioLandingVisit
      .aggregate<{
        _id: { source: string; campaign: string | null };
        visits: number;
      }>([
        {
          $match: {
            studioId,
            date: { $gte: dayStart(window.since), $lt: window.until },
          },
        },
        {
          $group: {
            _id: { source: "$source", campaign: "$campaign" },
            visits: { $sum: "$count" },
          },
        },
        { $sort: { visits: -1 } },
      ])
      .toArray();
  },

  /** Where booking-page visitors are, from the website analytics. */
  async getLandingAudience(
    window: AnalyticsWindow,
    path: string,
    field: "city" | "deviceType" | "channel",
  ) {
    return collections.sitePageview
      .aggregate<{ _id: string | null; views: number }>([
        {
          $match: {
            path,
            anonymous: false,
            createdAt: { $gte: window.since, $lt: window.until },
          },
        },
        { $group: { _id: `$${field}`, views: { $sum: 1 } } },
        { $sort: { views: -1 } },
        { $limit: 8 },
      ])
      .toArray();
  },
};

/** Landing visits are stored per UTC day: include the window's first day. */
function dayStart(date: Date) {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );
}
