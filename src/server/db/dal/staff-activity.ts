import { collections, type DBClient } from "@/server/db";
import { newId } from "@/server/db/helpers/base-column";
import { toRecord } from "@/server/db/helpers/mongo";
import {
  COLLECTIONS,
  type StaffActivityAction,
  type StaffActivityDoc,
} from "@/server/db/schema";

/**
 * One line of staff history. `fromReviewData` marks a line read from a
 * profile's own `reviewedBy` / `reviewedAt` (its latest review) rather than
 * from the log, for reviews made before the log existed.
 */
export type StaffActivityRecord = Omit<StaffActivityDoc, "_id"> & {
  id: string;
  fromReviewData: boolean;
};

function toStaffActivityRecord(doc: StaffActivityDoc): StaffActivityRecord {
  return { ...toRecord(doc), fromReviewData: false };
}

export const REVIEW_DECISION_ACTIONS = {
  approved: "photographer_approved",
  rejected: "photographer_rejected",
  on_hold: "photographer_on_hold",
} as const satisfies Record<string, StaffActivityAction>;

export type StaffActionCounts = {
  actorId: string;
  actorName: string;
  actorRole: string | null;
  counts: Partial<Record<StaffActivityAction, number>>;
  total: number;
};

export type StaffOnboardingOutcome = {
  actorId: string;
  onboarded: number;
  /** Of those onboarded, how many are live on the site right now. */
  liveNow: number;
  featuredNow: number;
};

/** The staff member taking an action, as the session describes them. */
export type StaffActor = { id: string; name: string; role?: string | null };

export const staffActivityDal = {
  /**
   * Writes one history line inside the caller's transaction, so the change
   * and its record commit or roll back together.
   */
  async logAction(
    actor: StaffActor,
    action: StaffActivityAction,
    photographer: { id: string; name: string | null },
    session: DBClient,
  ) {
    return this.create(
      {
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.role ?? null,
        action,
        photographerId: photographer.id,
        photographerName: photographer.name,
      },
      session,
    );
  },

  async create(
    data: Omit<StaffActivityDoc, "_id" | "createdAt"> & { createdAt?: Date },
    session?: DBClient,
  ) {
    const doc: StaffActivityDoc = {
      _id: newId(),
      createdAt: new Date(),
      ...data,
    };
    await collections.staffActivity.insertOne(doc, { session });
    return toStaffActivityRecord(doc);
  },

  /** Action counts per staff member for activity at or after `since`. */
  async countByActor({ since }: { since: Date }): Promise<StaffActionCounts[]> {
    const rows = await collections.staffActivity
      .aggregate<{
        _id: { actorId: string; action: StaffActivityAction };
        count: number;
        actorName: string;
        actorRole: string | null;
      }>([
        { $match: { createdAt: { $gte: since } } },
        { $sort: { createdAt: -1 } },
        {
          $group: {
            _id: { actorId: "$actorId", action: "$action" },
            count: { $sum: 1 },
            // Latest snapshot wins, so a renamed member shows their new name.
            actorName: { $first: "$actorName" },
            actorRole: { $first: "$actorRole" },
          },
        },
      ])
      .toArray();

    const byActor = new Map<string, StaffActionCounts>();
    for (const row of rows) {
      const entry = byActor.get(row._id.actorId) ?? {
        actorId: row._id.actorId,
        actorName: row.actorName,
        actorRole: row.actorRole,
        counts: {},
        total: 0,
      };
      entry.counts[row._id.action] = row.count;
      entry.total += row.count;
      byActor.set(row._id.actorId, entry);
    }

    return [...byActor.values()];
  },

  /**
   * For profiles each staff member created at or after `since`: how many
   * there are, and how many are live or featured today.
   */
  async onboardingOutcomesByActor({
    since,
  }: {
    since: Date;
  }): Promise<StaffOnboardingOutcome[]> {
    return collections.staffActivity
      .aggregate<StaffOnboardingOutcome>([
        {
          $match: {
            action: "photographer_created",
            createdAt: { $gte: since },
          },
        },
        {
          $lookup: {
            from: COLLECTIONS.photographer,
            localField: "photographerId",
            foreignField: "_id",
            as: "photographer",
            pipeline: [{ $project: { isPublished: 1, isFeatured: 1 } }],
          },
        },
        {
          $set: { photographer: { $first: "$photographer" } },
        },
        {
          $group: {
            _id: "$actorId",
            onboarded: { $sum: 1 },
            liveNow: {
              $sum: {
                $cond: [{ $eq: ["$photographer.isPublished", true] }, 1, 0],
              },
            },
            featuredNow: {
              $sum: {
                $cond: [{ $eq: ["$photographer.isFeatured", true] }, 1, 0],
              },
            },
          },
        },
        {
          $project: {
            _id: 0,
            actorId: "$_id",
            onboarded: 1,
            liveNow: 1,
            featuredNow: 1,
          },
        },
      ])
      .toArray();
  },

  /** When each staff member last did anything, whatever the range. */
  async lastActiveByActor(): Promise<Map<string, Date>> {
    const rows = await collections.staffActivity
      .aggregate<{ _id: string; lastActiveAt: Date }>([
        { $group: { _id: "$actorId", lastActiveAt: { $max: "$createdAt" } } },
      ])
      .toArray();

    return new Map(rows.map((row) => [row._id, row.lastActiveAt]));
  },

  async listRecent({
    limit,
    actorId,
    since,
  }: {
    limit: number;
    actorId?: string;
    since?: Date;
  }) {
    const docs = await collections.staffActivity
      .find({
        ...(actorId ? { actorId } : {}),
        ...(since ? { createdAt: { $gte: since } } : {}),
      })
      .sort({ createdAt: -1 })
      .limit(limit)
      .toArray();

    return docs.map(toStaffActivityRecord);
  },

  async listByPhotographer(photographerId: string, limit = 50) {
    const docs = await collections.staffActivity
      .find({ photographerId })
      .sort({ createdAt: -1 })
      .limit(limit)
      .toArray();

    return docs.map(toStaffActivityRecord);
  },

  /**
   * Each profile's latest review decision, read from the profile itself
   * (`reviewedBy`, `reviewedAt`, `status`), when the log has no entry for it.
   * This surfaces reviews made before the log existed without copying them,
   * and never double-counts one the log already holds (logged at or after
   * `reviewedAt`, in the same request). Earlier decisions on a profile were
   * overwritten and are gone.
   */
  async listUnloggedReviewDecisions({
    actorId,
    photographerId,
  }: {
    actorId?: string;
    photographerId?: string;
  } = {}): Promise<StaffActivityRecord[]> {
    const rows = await collections.photographer
      .aggregate<{
        _id: string;
        name: string | null;
        status: keyof typeof REVIEW_DECISION_ACTIONS;
        reviewedBy: string;
        reviewedAt: Date;
        reviewer: { name?: string; role?: string | null } | null;
      }>([
        {
          $match: {
            ...(photographerId ? { _id: photographerId } : {}),
            reviewedBy: actorId ? actorId : { $ne: null },
            reviewedAt: { $ne: null },
            status: { $in: Object.keys(REVIEW_DECISION_ACTIONS) },
          },
        },
        {
          $lookup: {
            from: COLLECTIONS.staffActivity,
            let: { pid: "$_id", at: "$reviewedAt" },
            pipeline: [
              {
                $match: {
                  $expr: {
                    $and: [
                      { $eq: ["$photographerId", "$$pid"] },
                      { $gte: ["$createdAt", "$$at"] },
                      {
                        $in: [
                          "$action",
                          Object.values(REVIEW_DECISION_ACTIONS),
                        ],
                      },
                    ],
                  },
                },
              },
              { $limit: 1 },
              { $project: { _id: 1 } },
            ],
            as: "logged",
          },
        },
        { $match: { logged: { $size: 0 } } },
        {
          $lookup: {
            from: COLLECTIONS.user,
            localField: "reviewedBy",
            foreignField: "_id",
            as: "reviewer",
            pipeline: [{ $project: { name: 1, role: 1 } }],
          },
        },
        {
          $project: {
            name: 1,
            status: 1,
            reviewedBy: 1,
            reviewedAt: 1,
            reviewer: { $first: "$reviewer" },
          },
        },
        { $sort: { reviewedAt: -1 } },
      ])
      .toArray();

    return rows.map((row) => ({
      id: `review-${row._id}`,
      actorId: row.reviewedBy,
      actorName: row.reviewer?.name ?? "Unknown staff member",
      actorRole: row.reviewer?.role ?? null,
      action: REVIEW_DECISION_ACTIONS[row.status],
      photographerId: row._id,
      photographerName: row.name,
      createdAt: row.reviewedAt,
      fromReviewData: true,
    }));
  },
};
