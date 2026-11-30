import { collections, type DBClient } from "@/server/db";
import { newId } from "@/server/db/helpers/base-column";
import {
  type DashboardSeriesPoint,
  type DashboardTimeBucket,
  seriesStages,
} from "@/server/db/helpers/date-bucket";
import type { photographerEventTypeEnum } from "@/server/db/schema";
import type { PhotographerContactEventMethod } from "@/zod/schema/photographer-event";

export type PhotographerEventType = (typeof photographerEventTypeEnum)[number];

const CONTACT_EVENT_TYPES: PhotographerEventType[] = [
  "contact_call",
  "contact_email",
];

function contactMethodToEventType(
  method: PhotographerContactEventMethod,
): PhotographerEventType {
  return method === "call" ? "contact_call" : "contact_email";
}

function gatedMethodToEventType(
  method: PhotographerContactEventMethod,
): PhotographerEventType {
  return method === "call" ? "gated_call" : "gated_email";
}

export const photographerEventDal = {
  contactMethodToEventType,
  gatedMethodToEventType,

  /** Only live profiles count; stops junk ids from filling the collection. */
  async isPublishedPhotographer(photographerId: string, session?: DBClient) {
    const count = await collections.photographer.countDocuments(
      { _id: photographerId, isPublished: true },
      { limit: 1, session },
    );
    return count > 0;
  },

  async recordEvent(
    {
      photographerId,
      viewerUserId,
      eventType,
    }: {
      photographerId: string;
      viewerUserId: string | null;
      eventType: PhotographerEventType;
    },
    session?: DBClient,
  ) {
    await collections.photographerEvent.insertOne(
      {
        _id: newId(),
        photographerId,
        viewerUserId,
        eventType,
        createdAt: new Date(),
      },
      { session },
    );
  },

  async getEventCounts(
    photographerId: string,
    since: Date,
    session?: DBClient,
  ): Promise<{ views: number; contactCalls: number; contactEmails: number }> {
    // count(*) filter (where event_type = ...)
    const countOf = (eventType: PhotographerEventType) => ({
      $sum: { $cond: [{ $eq: ["$eventType", eventType] }, 1, 0] },
    });
    const [result] = await collections.photographerEvent
      .aggregate<{
        views: number;
        contactCalls: number;
        contactEmails: number;
      }>(
        [
          { $match: { photographerId, createdAt: { $gte: since } } },
          {
            $group: {
              _id: null,
              views: countOf("view"),
              contactCalls: countOf("contact_call"),
              contactEmails: countOf("contact_email"),
            },
          },
          { $project: { _id: 0 } },
        ],
        { session },
      )
      .toArray();

    return result ?? { views: 0, contactCalls: 0, contactEmails: 0 };
  },

  async getEventSeries(
    {
      photographerId,
      eventType,
      bucket,
      since,
    }: {
      photographerId: string;
      eventType: PhotographerEventType;
      bucket: DashboardTimeBucket;
      since: Date;
    },
    session?: DBClient,
  ): Promise<DashboardSeriesPoint[]> {
    return collections.photographerEvent
      .aggregate<DashboardSeriesPoint>(
        [
          {
            $match: { photographerId, eventType, createdAt: { $gte: since } },
          },
          ...seriesStages(bucket, "createdAt"),
        ],
        { session },
      )
      .toArray();
  },

  async getRecentContactEvents(
    photographerId: string,
    limit: number,
    session?: DBClient,
  ): Promise<{ eventType: PhotographerEventType; createdAt: Date }[]> {
    return collections.photographerEvent
      .find(
        { photographerId, eventType: { $in: CONTACT_EVENT_TYPES } },
        { projection: { _id: 0, eventType: 1, createdAt: 1 }, session },
      )
      .sort({ createdAt: -1 })
      .limit(limit)
      .toArray();
  },

  async getContactedPhotographerIdsByUserId(
    userId: string,
    session?: DBClient,
  ): Promise<string[]> {
    const rows = await collections.photographerEvent
      .aggregate<{ _id: string }>(
        [
          {
            $match: {
              viewerUserId: userId,
              eventType: { $in: CONTACT_EVENT_TYPES },
            },
          },
          {
            $group: {
              _id: "$photographerId",
              lastContactedAt: { $max: "$createdAt" },
            },
          },
          { $sort: { lastContactedAt: -1 } },
        ],
        { session },
      )
      .toArray();

    return rows.map((row) => row._id);
  },
};
