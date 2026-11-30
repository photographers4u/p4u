import type { Filter } from "mongodb";
import { collections } from "@/server/db";
import {
  type DashboardTimeBucket,
  dateTruncExpression,
} from "@/server/db/helpers/date-bucket";
import { escapeRegex } from "@/server/db/helpers/mongo";
import type { UserDoc } from "@/server/db/schema";

/**
 * Platform-wide read queries behind the admin analytics pages (marketplace
 * engagement, P4U Studio adoption and the user directory). Every query is
 * read-only and scoped to a `[since, until)` window where it makes sense.
 */

export type AnalyticsWindow = { since: Date; until: Date };

export type EventTotals = {
  views: number;
  contactCalls: number;
  contactEmails: number;
  /** Signed-out clicks that were sent to sign in. */
  gatedCalls: number;
  gatedEmails: number;
};

export type EventSeriesPoint = {
  bucket: Date;
  views: number;
  contacts: number;
  gated: number;
};

export type PhotographerEngagementRow = {
  photographerId: string;
  name: string | null;
  slug: string | null;
  city: string | null;
  isPublished: boolean;
  views: number;
  contacts: number;
};

const CONTACT_TYPES = ["contact_call", "contact_email"] as const;

const inWindow = ({ since, until }: AnalyticsWindow) => ({
  $gte: since,
  $lt: until,
});

const countWhere = (expression: unknown) => ({
  $sum: { $cond: [expression, 1, 0] },
});

const isContact = { $in: ["$eventType", [...CONTACT_TYPES]] };
const isGated = { $in: ["$eventType", ["gated_call", "gated_email"]] };

export const adminAnalyticsDal = {
  // -------------------------------------------------------------------------
  // Marketplace engagement (photographer profile events)
  // -------------------------------------------------------------------------

  async getEventTotals(window: AnalyticsWindow): Promise<EventTotals> {
    const [row] = await collections.photographerEvent
      .aggregate<EventTotals>([
        { $match: { createdAt: inWindow(window) } },
        {
          $group: {
            _id: null,
            views: countWhere({ $eq: ["$eventType", "view"] }),
            contactCalls: countWhere({ $eq: ["$eventType", "contact_call"] }),
            contactEmails: countWhere({
              $eq: ["$eventType", "contact_email"],
            }),
            gatedCalls: countWhere({ $eq: ["$eventType", "gated_call"] }),
            gatedEmails: countWhere({ $eq: ["$eventType", "gated_email"] }),
          },
        },
        { $project: { _id: 0 } },
      ])
      .toArray();

    return (
      row ?? {
        views: 0,
        contactCalls: 0,
        contactEmails: 0,
        gatedCalls: 0,
        gatedEmails: 0,
      }
    );
  },

  /** Signed-in people who viewed or contacted at least one profile. */
  async getUniqueVisitorCounts(window: AnalyticsWindow): Promise<{
    uniqueViewers: number;
    uniqueContacters: number;
    anonymousViews: number;
  }> {
    const [row] = await collections.photographerEvent
      .aggregate<{
        viewers: (string | null)[];
        contacters: (string | null)[];
        anonymousViews: number;
      }>([
        { $match: { createdAt: inWindow(window) } },
        {
          $group: {
            _id: null,
            viewers: {
              $addToSet: {
                $cond: [{ $eq: ["$eventType", "view"] }, "$viewerUserId", null],
              },
            },
            contacters: {
              $addToSet: { $cond: [isContact, "$viewerUserId", null] },
            },
            anonymousViews: countWhere({
              $and: [
                { $eq: ["$eventType", "view"] },
                { $eq: [{ $ifNull: ["$viewerUserId", null] }, null] },
              ],
            }),
          },
        },
      ])
      .toArray();

    if (!row) {
      return { uniqueViewers: 0, uniqueContacters: 0, anonymousViews: 0 };
    }

    return {
      uniqueViewers: row.viewers.filter(Boolean).length,
      uniqueContacters: row.contacters.filter(Boolean).length,
      anonymousViews: row.anonymousViews,
    };
  },

  async getEventSeries(
    window: AnalyticsWindow,
    bucket: DashboardTimeBucket,
  ): Promise<EventSeriesPoint[]> {
    return collections.photographerEvent
      .aggregate<EventSeriesPoint>([
        { $match: { createdAt: inWindow(window) } },
        {
          $group: {
            _id: dateTruncExpression(bucket, "createdAt"),
            views: countWhere({ $eq: ["$eventType", "view"] }),
            contacts: countWhere(isContact),
            gated: countWhere(isGated),
          },
        },
        { $sort: { _id: 1 } },
        {
          $project: { _id: 0, bucket: "$_id", views: 1, contacts: 1, gated: 1 },
        },
      ])
      .toArray();
  },

  async getTopPhotographers(
    window: AnalyticsWindow,
    sortBy: "views" | "contacts",
    limit: number,
  ): Promise<PhotographerEngagementRow[]> {
    return collections.photographerEvent
      .aggregate<PhotographerEngagementRow>([
        { $match: { createdAt: inWindow(window) } },
        {
          $group: {
            _id: "$photographerId",
            views: countWhere({ $eq: ["$eventType", "view"] }),
            contacts: countWhere(isContact),
          },
        },
        { $match: { [sortBy]: { $gt: 0 } } },
        { $sort: { [sortBy]: -1, _id: 1 } },
        { $limit: limit },
        {
          $lookup: {
            from: collections.photographer.collectionName,
            localField: "_id",
            foreignField: "_id",
            as: "photographer",
          },
        },
        { $unwind: "$photographer" },
        {
          $project: {
            _id: 0,
            photographerId: "$_id",
            name: "$photographer.name",
            slug: "$photographer.slug",
            city: "$photographer.locationCity",
            isPublished: "$photographer.isPublished",
            views: 1,
            contacts: 1,
          },
        },
      ])
      .toArray();
  },

  /** Contact clicks grouped by the photographer's city: where demand is. */
  async getContactsByCity(
    window: AnalyticsWindow,
    limit: number,
  ): Promise<{ city: string; contacts: number; views: number }[]> {
    return collections.photographerEvent
      .aggregate<{ city: string; contacts: number; views: number }>([
        { $match: { createdAt: inWindow(window) } },
        {
          $group: {
            _id: "$photographerId",
            views: countWhere({ $eq: ["$eventType", "view"] }),
            contacts: countWhere(isContact),
          },
        },
        {
          $lookup: {
            from: collections.photographer.collectionName,
            localField: "_id",
            foreignField: "_id",
            pipeline: [{ $project: { locationCity: 1 } }],
            as: "photographer",
          },
        },
        { $unwind: "$photographer" },
        {
          $group: {
            _id: { $ifNull: ["$photographer.locationCity", "Unknown"] },
            views: { $sum: "$views" },
            contacts: { $sum: "$contacts" },
          },
        },
        { $sort: { contacts: -1, views: -1 } },
        { $limit: limit },
        { $project: { _id: 0, city: "$_id", views: 1, contacts: 1 } },
      ])
      .toArray();
  },

  /** Live profiles that nobody opened in the window. */
  async getUnseenLivePhotographerCount(window: AnalyticsWindow) {
    const viewedIds = await collections.photographerEvent.distinct(
      "photographerId",
      { eventType: "view", createdAt: inWindow(window) },
    );

    return collections.photographer.countDocuments({
      isPublished: true,
      _id: { $nin: viewedIds },
    });
  },

  async countBookmarks(window: AnalyticsWindow) {
    return collections.bookmark.countDocuments({
      createdAt: inWindow(window),
    });
  },

  // -------------------------------------------------------------------------
  // P4U Studio adoption
  // -------------------------------------------------------------------------

  async getStudioCounts(window: AnalyticsWindow): Promise<{
    total: number;
    newInWindow: number;
    solo: number;
    team: number;
    withLandingPage: number;
  }> {
    const [row] = await collections.studio
      .aggregate<{
        total: number;
        newInWindow: number;
        solo: number;
        team: number;
        withLandingPage: number;
      }>([
        {
          $group: {
            _id: null,
            total: { $sum: 1 },
            newInWindow: countWhere({
              $and: [
                { $gte: ["$createdAt", window.since] },
                { $lt: ["$createdAt", window.until] },
              ],
            }),
            solo: countWhere({ $eq: ["$kind", "solo"] }),
            team: countWhere({ $eq: ["$kind", "studio"] }),
            withLandingPage: countWhere({
              $eq: ["$landingPage.enabled", true],
            }),
          },
        },
        { $project: { _id: 0 } },
      ])
      .toArray();

    return (
      row ?? { total: 0, newInWindow: 0, solo: 0, team: 0, withLandingPage: 0 }
    );
  },

  /** Studios that created or recorded anything in the window. */
  async getActiveStudioIds(window: AnalyticsWindow): Promise<string[]> {
    const range = inWindow(window);
    const lists = await Promise.all([
      collections.studioEnquiry.distinct("studioId", { createdAt: range }),
      collections.studioProject.distinct("studioId", { updatedAt: range }),
      collections.studioTransaction.distinct("studioId", { createdAt: range }),
      collections.studioTask.distinct("studioId", { updatedAt: range }),
      collections.studioQuotation.distinct("studioId", { createdAt: range }),
    ]);

    return [...new Set(lists.flat())];
  },

  async getEnquiryBreakdown(window: AnalyticsWindow): Promise<{
    total: number;
    byStatus: { key: string; count: number }[];
    byChannel: { key: string; count: number }[];
    bySource: { key: string; count: number }[];
  }> {
    const [row] = await collections.studioEnquiry
      .aggregate<{
        total: { count: number }[];
        byStatus: { key: string; count: number }[];
        byChannel: { key: string; count: number }[];
        bySource: { key: string; count: number }[];
      }>([
        { $match: { receivedAt: inWindow(window) } },
        {
          $facet: {
            total: [{ $count: "count" }],
            byStatus: groupCount("$status"),
            byChannel: groupCount("$channel"),
            bySource: groupCount("$source"),
          },
        },
      ])
      .toArray();

    return {
      total: row?.total[0]?.count ?? 0,
      byStatus: row?.byStatus ?? [],
      byChannel: row?.byChannel ?? [],
      bySource: row?.bySource ?? [],
    };
  },

  async getProjectStats(window: AnalyticsWindow): Promise<{
    created: number;
    bookedValue: number;
    contractsAccepted: number;
    byType: { key: string; count: number }[];
  }> {
    const [row] = await collections.studioProject
      .aggregate<{
        totals: {
          created: number;
          bookedValue: number;
          contractsAccepted: number;
        }[];
        byType: { key: string; count: number }[];
      }>([
        { $match: { createdAt: inWindow(window) } },
        {
          $facet: {
            totals: [
              {
                $group: {
                  _id: null,
                  created: { $sum: 1 },
                  bookedValue: { $sum: { $ifNull: ["$totalValue", 0] } },
                  contractsAccepted: countWhere({
                    $eq: ["$contractStatus", "accepted"],
                  }),
                },
              },
            ],
            byType: groupCount("$type"),
          },
        },
      ])
      .toArray();

    const totals = row?.totals[0];

    return {
      created: totals?.created ?? 0,
      bookedValue: totals?.bookedValue ?? 0,
      contractsAccepted: totals?.contractsAccepted ?? 0,
      byType: row?.byType ?? [],
    };
  },

  async getPaymentsReceived(window: AnalyticsWindow): Promise<number> {
    const [row] = await collections.studioTransaction
      .aggregate<{ amount: number }>([
        { $match: { kind: "payment", date: inWindow(window) } },
        { $group: { _id: null, amount: { $sum: "$amount" } } },
      ])
      .toArray();

    return row?.amount ?? 0;
  },

  async getQuotationStats(
    window: AnalyticsWindow,
  ): Promise<{ key: string; count: number }[]> {
    return collections.studioQuotation
      .aggregate<{ key: string; count: number }>([
        { $match: { createdAt: inWindow(window) } },
        ...groupCount("$status"),
      ])
      .toArray();
  },

  async getLandingVisits(window: AnalyticsWindow): Promise<number> {
    const [row] = await collections.studioLandingVisit
      .aggregate<{ visits: number }>([
        { $match: { date: inWindow(window) } },
        { $group: { _id: null, visits: { $sum: "$count" } } },
      ])
      .toArray();

    return row?.visits ?? 0;
  },

  async getStudioSeries(
    window: AnalyticsWindow,
    bucket: DashboardTimeBucket,
  ): Promise<{ bucket: Date; enquiries: number; projects: number }[]> {
    const [enquiries, projects] = await Promise.all([
      collections.studioEnquiry
        .aggregate<{ bucket: Date; count: number }>([
          { $match: { receivedAt: inWindow(window) } },
          {
            $group: {
              _id: dateTruncExpression(bucket, "receivedAt"),
              count: { $sum: 1 },
            },
          },
          { $project: { _id: 0, bucket: "$_id", count: 1 } },
        ])
        .toArray(),
      collections.studioProject
        .aggregate<{ bucket: Date; count: number }>([
          { $match: { createdAt: inWindow(window) } },
          {
            $group: {
              _id: dateTruncExpression(bucket, "createdAt"),
              count: { $sum: 1 },
            },
          },
          { $project: { _id: 0, bucket: "$_id", count: 1 } },
        ])
        .toArray(),
    ]);

    const merged = new Map<
      number,
      { bucket: Date; enquiries: number; projects: number }
    >();
    const entry = (bucketDate: Date) => {
      const key = bucketDate.getTime();
      const existing = merged.get(key);
      if (existing) return existing;
      const created = { bucket: bucketDate, enquiries: 0, projects: 0 };
      merged.set(key, created);
      return created;
    };
    for (const point of enquiries) entry(point.bucket).enquiries = point.count;
    for (const point of projects) entry(point.bucket).projects = point.count;

    return [...merged.values()].sort(
      (a, b) => a.bucket.getTime() - b.bucket.getTime(),
    );
  },

  /** Per-studio activity in the window, for the leaderboard. */
  async getStudioLeaderboard(
    window: AnalyticsWindow,
    limit: number,
  ): Promise<
    {
      studioId: string;
      name: string;
      city: string | null;
      kind: string;
      ownerName: string | null;
      ownerEmail: string | null;
      createdAt: Date;
      enquiries: number;
      projects: number;
      revenue: number;
      members: number;
    }[]
  > {
    const range = inWindow(window);
    const [enquiries, projects, revenue] = await Promise.all([
      collections.studioEnquiry
        .aggregate<{ _id: string; count: number }>([
          { $match: { receivedAt: range } },
          { $group: { _id: "$studioId", count: { $sum: 1 } } },
        ])
        .toArray(),
      collections.studioProject
        .aggregate<{ _id: string; count: number }>([
          { $match: { createdAt: range } },
          { $group: { _id: "$studioId", count: { $sum: 1 } } },
        ])
        .toArray(),
      collections.studioTransaction
        .aggregate<{ _id: string; count: number }>([
          { $match: { kind: "payment", date: range } },
          { $group: { _id: "$studioId", count: { $sum: "$amount" } } },
        ])
        .toArray(),
    ]);

    const scores = new Map<
      string,
      { enquiries: number; projects: number; revenue: number }
    >();
    const score = (id: string) => {
      const existing = scores.get(id);
      if (existing) return existing;
      const created = { enquiries: 0, projects: 0, revenue: 0 };
      scores.set(id, created);
      return created;
    };
    for (const row of enquiries) score(row._id).enquiries = row.count;
    for (const row of projects) score(row._id).projects = row.count;
    for (const row of revenue) score(row._id).revenue = row.count;

    const topIds = [...scores.entries()]
      .sort(
        ([, a], [, b]) =>
          b.projects - a.projects ||
          b.enquiries - a.enquiries ||
          b.revenue - a.revenue,
      )
      .slice(0, limit)
      .map(([id]) => id);

    if (topIds.length === 0) return [];

    const [studios, memberCounts] = await Promise.all([
      collections.studio
        .find(
          { _id: { $in: topIds } },
          {
            projection: {
              name: 1,
              city: 1,
              kind: 1,
              ownerId: 1,
              createdAt: 1,
            },
          },
        )
        .toArray(),
      collections.studioMember
        .aggregate<{ _id: string; count: number }>([
          { $match: { studioId: { $in: topIds } } },
          { $group: { _id: "$studioId", count: { $sum: 1 } } },
        ])
        .toArray(),
    ]);
    const owners = await collections.user
      .find(
        { _id: { $in: studios.map((studio) => studio.ownerId) } },
        { projection: { name: 1, email: 1 } },
      )
      .toArray();

    const studioById = new Map(studios.map((studio) => [studio._id, studio]));
    const ownerById = new Map(owners.map((owner) => [owner._id, owner]));
    const membersById = new Map(
      memberCounts.map((row) => [row._id, row.count]),
    );

    return topIds.flatMap((id) => {
      const studio = studioById.get(id);
      if (!studio) return [];
      const owner = ownerById.get(studio.ownerId);
      const activity = scores.get(id) ?? {
        enquiries: 0,
        projects: 0,
        revenue: 0,
      };
      return [
        {
          studioId: id,
          name: studio.name,
          city: studio.city ?? null,
          kind: studio.kind,
          ownerName: owner?.name ?? null,
          ownerEmail: owner?.email ?? null,
          createdAt: studio.createdAt,
          members: membersById.get(id) ?? 0,
          ...activity,
        },
      ];
    });
  },

  // -------------------------------------------------------------------------
  // User directory
  // -------------------------------------------------------------------------

  async getUserDirectoryStats(activeSince: Date): Promise<{
    total: number;
    emailVerified: number;
    phoneVerified: number;
    banned: number;
    activeRecently: number;
  }> {
    const [[row], activeIds] = await Promise.all([
      collections.user
        .aggregate<{
          total: number;
          emailVerified: number;
          phoneVerified: number;
          banned: number;
        }>([
          {
            $group: {
              _id: null,
              total: { $sum: 1 },
              emailVerified: countWhere({ $eq: ["$emailVerified", true] }),
              phoneVerified: countWhere({
                $eq: ["$phoneNumberVerified", true],
              }),
              banned: countWhere({ $eq: ["$banned", true] }),
            },
          },
        ])
        .toArray(),
      collections.session.distinct("userId", {
        updatedAt: { $gte: activeSince },
      }),
    ]);

    return {
      total: row?.total ?? 0,
      emailVerified: row?.emailVerified ?? 0,
      phoneVerified: row?.phoneVerified ?? 0,
      banned: row?.banned ?? 0,
      activeRecently: activeIds.length,
    };
  },

  async countUsers(filters: { query: string; role: string }) {
    return collections.user.countDocuments(buildUserFilter(filters));
  },

  async listUsers({
    query,
    role,
    offset,
    limit,
  }: {
    query: string;
    role: string;
    offset: number;
    limit: number;
  }) {
    return collections.user
      .find(buildUserFilter({ query, role }), {
        projection: {
          name: 1,
          email: 1,
          emailVerified: 1,
          role: 1,
          banned: 1,
          phoneNumber: 1,
          phoneNumberVerified: 1,
          createdAt: 1,
        },
      })
      .sort({ createdAt: -1, _id: 1 })
      .skip(offset)
      .limit(limit)
      .toArray();
  },

  /** Per-user activity for one page of the directory. */
  async getUserActivity(userIds: string[]) {
    if (userIds.length === 0) {
      return {
        lastActive: new Map<string, Date>(),
        bookmarks: new Map<string, number>(),
        contacts: new Map<string, number>(),
        photographers: new Map<string, { id: string; status: string | null }>(),
        studios: new Map<string, { id: string; name: string }>(),
      };
    }

    const [sessions, bookmarks, contacts, photographers, studios] =
      await Promise.all([
        collections.session
          .aggregate<{ _id: string; lastActive: Date }>([
            { $match: { userId: { $in: userIds } } },
            { $group: { _id: "$userId", lastActive: { $max: "$updatedAt" } } },
          ])
          .toArray(),
        collections.bookmark
          .aggregate<{ _id: string; count: number }>([
            { $match: { userId: { $in: userIds } } },
            { $group: { _id: "$userId", count: { $sum: 1 } } },
          ])
          .toArray(),
        collections.photographerEvent
          .aggregate<{ _id: string; count: number }>([
            {
              $match: {
                viewerUserId: { $in: userIds },
                eventType: { $in: [...CONTACT_TYPES] },
              },
            },
            { $group: { _id: "$viewerUserId", count: { $sum: 1 } } },
          ])
          .toArray(),
        collections.photographer
          .find(
            { userId: { $in: userIds } },
            { projection: { userId: 1, status: 1 } },
          )
          .toArray(),
        collections.studio
          .find(
            { ownerId: { $in: userIds } },
            { projection: { ownerId: 1, name: 1 } },
          )
          .toArray(),
      ]);

    return {
      lastActive: new Map(sessions.map((row) => [row._id, row.lastActive])),
      bookmarks: new Map(bookmarks.map((row) => [row._id, row.count])),
      contacts: new Map(contacts.map((row) => [row._id, row.count])),
      photographers: new Map(
        photographers.map((row) => [
          row.userId,
          { id: row._id, status: row.status ?? null },
        ]),
      ),
      studios: new Map(
        studios.map((row) => [row.ownerId, { id: row._id, name: row.name }]),
      ),
    };
  },
};

function buildUserFilter({
  query,
  role,
}: {
  query: string;
  role: string;
}): Filter<UserDoc> {
  const filter: Filter<UserDoc> = {};
  const trimmed = query.trim();
  if (trimmed) {
    const pattern = { $regex: escapeRegex(trimmed), $options: "i" };
    filter.$or = [
      { name: pattern },
      { email: pattern },
      { phoneNumber: pattern },
    ];
  }
  if (role === "user") {
    filter.role = { $in: [null, "user"] };
  } else if (role !== "all") {
    filter.role = role;
  }
  return filter;
}

function groupCount(field: string) {
  return [
    { $group: { _id: field, count: { $sum: 1 } } },
    { $sort: { count: -1 as const } },
    { $project: { _id: 0, key: { $ifNull: ["$_id", "unknown"] }, count: 1 } },
  ];
}
