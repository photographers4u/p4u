import { collections } from "@/server/db";
import { COLLECTIONS } from "@/server/db/schema";
import type { PhotographerWorkflowStatus } from "@/zod/schema/photographer";

/** Statuses that wait on a staff decision, in the order the team works them. */
export const REVIEW_QUEUE_STATUSES = [
  "submitted",
  "pending_verification",
  "on_hold",
] as const satisfies readonly PhotographerWorkflowStatus[];

export type ReviewQueueStatus = (typeof REVIEW_QUEUE_STATUSES)[number];

export type ReviewQueueItem = {
  id: string;
  name: string | null;
  avatar: string | null;
  locationCity: string | null;
  status: ReviewQueueStatus;
  /** Last change to the profile: what the queue measures waiting from. */
  updatedAt: Date;
  createdAt: Date;
  uploadsCount: number;
  specialitiesCount: number;
  bioLength: number;
};

const QUEUE_LIMIT = 500;

export const reviewQueueDal = {
  async countByStatus(): Promise<Record<ReviewQueueStatus, number>> {
    const rows = await collections.photographer
      .aggregate<{ _id: ReviewQueueStatus; count: number }>([
        { $match: { status: { $in: [...REVIEW_QUEUE_STATUSES] } } },
        { $group: { _id: "$status", count: { $sum: 1 } } },
      ])
      .toArray();

    const counts = Object.fromEntries(
      REVIEW_QUEUE_STATUSES.map((status) => [status, 0]),
    ) as Record<ReviewQueueStatus, number>;
    for (const row of rows) counts[row._id] = row.count;
    return counts;
  },

  /** One status, longest-waiting first, with what a reviewer checks. */
  async list(status: ReviewQueueStatus): Promise<ReviewQueueItem[]> {
    return collections.photographer
      .aggregate<ReviewQueueItem>([
        { $match: { status } },
        { $sort: { updatedAt: 1 } },
        { $limit: QUEUE_LIMIT },
        {
          $lookup: {
            from: COLLECTIONS.photographerUpload,
            localField: "_id",
            foreignField: "photographerId",
            as: "uploads",
            pipeline: [{ $project: { _id: 1 } }],
          },
        },
        {
          $lookup: {
            from: COLLECTIONS.photographerSpeciality,
            localField: "_id",
            foreignField: "photographerId",
            as: "specialities",
            pipeline: [{ $project: { _id: 1 } }],
          },
        },
        {
          $project: {
            _id: 0,
            id: "$_id",
            name: 1,
            avatar: 1,
            locationCity: 1,
            status: 1,
            updatedAt: 1,
            createdAt: 1,
            uploadsCount: { $size: "$uploads" },
            specialitiesCount: { $size: "$specialities" },
            bioLength: { $strLenCP: { $ifNull: ["$bio", ""] } },
          },
        },
      ])
      .toArray();
  },
};
