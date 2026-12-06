import type { Document, Filter } from "mongodb";
import {
  DEFAULT_PUBLIC_PHOTOGRAPHER_EXPLORE_SORT,
  type PublicPhotographerExploreFilters,
  type PublicPhotographerExploreSort,
} from "@/lib/public-photographer-explore";
import { collections, type DBClient } from "@/server/db";
import {
  primaryKeyFields,
  timestampFields,
} from "@/server/db/helpers/base-column";
import {
  type DashboardSeriesPoint,
  type DashboardTimeBucket,
  seriesStages,
} from "@/server/db/helpers/date-bucket";
import {
  definedFields,
  escapeRegex,
  type RecordOf,
  textSortCollation,
  toRecord,
} from "@/server/db/helpers/mongo";
import { syncStudioOwnerName } from "@/server/db/helpers/studio-owner-name";
import { COLLECTIONS, type PhotographerDoc } from "@/server/db/schema";
import {
  type AdminPhotographerListCityFilter,
  type AdminPhotographerListOnboardingStepFilter,
  type AdminPhotographerListSort,
  type AdminPhotographerListStatusFilter,
  PHOTOGRAPHER_STALE_THRESHOLD_DAYS,
  type PhotographerWorkflowStatus,
} from "@/zod/schema/photographer";

const STALE_PHOTOGRAPHER_STATUSES: PhotographerWorkflowStatus[] = [
  "submitted",
  "pending_verification",
  "on_hold",
];

export type PhotographerRecord = RecordOf<PhotographerDoc>;
export type CreatePhotographerData = Pick<PhotographerRecord, "userId"> &
  Partial<Omit<PhotographerRecord, "id" | "createdAt" | "updatedAt">>;
export type UpdatePhotographerData = Partial<CreatePhotographerData>;
export type AdminPhotographerListFilters = {
  query?: string;
  sort?: AdminPhotographerListSort;
  status?: AdminPhotographerListStatusFilter;
  city?: AdminPhotographerListCityFilter;
  onboardingStep?: AdminPhotographerListOnboardingStepFilter;
  createdFrom?: Date;
  createdTo?: Date;
  stale?: boolean;
  /** Only these photographers (e.g. an action-item filter). */
  photographerIds?: string[];
};
export type AdminPhotographerListQuery = AdminPhotographerListFilters & {
  limit: number;
  offset: number;
};
export type PublicPhotographerExploreListFilters = {
  experience?: PublicPhotographerExploreFilters["experience"];
  location?: PublicPhotographerExploreFilters["location"];
  photographerIds?: string[];
  /** Hidden from results (e.g. busy on the date a client picked). */
  excludePhotographerIds?: string[];
  query?: PublicPhotographerExploreFilters["query"];
  sort?: PublicPhotographerExploreFilters["sort"];
};
export type PublicPhotographerExplorePageQuery =
  PublicPhotographerExploreListFilters & {
    limit: number;
    offset: number;
    /** Search relevance order; replaces the default "recommended" sort. */
    orderByIds?: string[];
  };
export type AdminPhotographerListRow = {
  id: string;
  userId: string;
  name: string | null;
  avatar: string | null;
  locationCity: PhotographerRecord["locationCity"];
  onboardingStep: PhotographerRecord["onboardingStep"];
  isPublished: boolean;
  isFeatured: boolean;
  status: PhotographerRecord["status"];
  rejectionReason: string | null;
  reviewedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  contactEmail: string | null;
  contactEmailVerified: boolean | null;
  contactPhone: string | null;
  contactIsPublic: boolean | null;
};

// `case coalesce(status, 'draft') when 'pending_verification' then 0 ... else 4 end`
const reviewQueuePriority = [
  ["pending_verification", 0],
  ["submitted", 0],
  ["draft", 1],
  ["on_hold", 2],
  ["rejected", 3],
] as const;
const reviewQueueDefaultPriority = 4;

const toPhotographerRecord = (doc: PhotographerDoc): PhotographerRecord =>
  toRecord(doc);

function containsPattern(value: string) {
  return { $regex: escapeRegex(value), $options: "i" };
}

// photographer LEFT JOIN photographer_contact
const joinContactStages: Document[] = [
  {
    $lookup: {
      from: COLLECTIONS.photographerContact,
      localField: "_id",
      foreignField: "photographerId",
      as: "contact",
    },
  },
  { $unwind: { path: "$contact", preserveNullAndEmptyArrays: true } },
];

function buildAdminPhotographerListStages({
  query,
  status,
  city,
  onboardingStep,
  createdFrom,
  createdTo,
  stale,
  photographerIds,
}: AdminPhotographerListFilters): Document[] {
  const conditions: Filter<PhotographerDoc>[] = [];

  if (photographerIds) {
    conditions.push({ _id: { $in: photographerIds } });
  }
  const trimmedQuery = query?.trim();

  if (status && status !== "all") {
    conditions.push(
      status === "draft"
        ? { $or: [{ status: "draft" }, { status: null }] }
        : { status },
    );
  }

  if (city && city !== "all") {
    conditions.push({ locationCity: city });
  }

  if (onboardingStep && onboardingStep !== "all") {
    conditions.push({ onboardingStep });
  }

  if (createdFrom || createdTo) {
    conditions.push({
      createdAt: {
        ...(createdFrom ? { $gte: createdFrom } : {}),
        ...(createdTo ? { $lte: createdTo } : {}),
      },
    });
  }

  if (stale) {
    const staleBefore = new Date(
      Date.now() - PHOTOGRAPHER_STALE_THRESHOLD_DAYS * 24 * 60 * 60 * 1000,
    );

    conditions.push({
      status: { $in: STALE_PHOTOGRAPHER_STATUSES },
      updatedAt: { $lt: staleBefore },
    });
  }

  const stages: Document[] =
    conditions.length > 0 ? [{ $match: { $and: conditions } }] : [];

  stages.push(...joinContactStages);

  if (trimmedQuery) {
    stages.push({
      $match: {
        $or: [
          { name: containsPattern(trimmedQuery) },
          { "contact.email": containsPattern(trimmedQuery) },
        ],
      },
    });
  }

  return stages;
}

/** Returns `null` when the filter can never match (the old `sql\`false\``). */
function buildPublicPhotographerExploreFilter({
  experience,
  location,
  photographerIds,
  excludePhotographerIds,
  query,
}: PublicPhotographerExploreListFilters): Filter<PhotographerDoc> | null {
  if (photographerIds && photographerIds.length === 0) {
    return null;
  }

  const filter: Filter<PhotographerDoc> = { isPublished: true };
  const trimmedQuery = query?.trim();

  if (trimmedQuery) {
    filter.name = containsPattern(trimmedQuery);
  }

  if (experience) {
    filter.experienceYears = experience;
  }

  if (location) {
    filter.locationCity = location;
  }

  if (photographerIds || excludePhotographerIds?.length) {
    filter._id = {
      ...(photographerIds ? { $in: photographerIds } : {}),
      ...(excludePhotographerIds?.length
        ? { $nin: excludePhotographerIds }
        : {}),
    };
  }

  return filter;
}

function getPublicExploreSort(sort: PublicPhotographerExploreSort): Document {
  switch (sort) {
    case "recommended":
      // rankScore is recomputed nightly; unscored profiles fall back to newest.
      return { rankScore: -1, createdAt: -1, _id: -1 };
    case "oldest":
      return { createdAt: 1, updatedAt: 1, _id: 1 };
    case "name_asc":
      return { _sortName: 1, createdAt: -1, _id: 1 };
    case "name_desc":
      return { _sortName: -1, createdAt: -1, _id: -1 };
    default:
      return { createdAt: -1, updatedAt: -1, _id: -1 };
  }
}

function getAdminListSort(sort: AdminPhotographerListSort): Document {
  switch (sort) {
    case "updated_asc":
      return { updatedAt: 1, createdAt: 1, _id: 1 };
    case "created_desc":
      return { createdAt: -1, updatedAt: -1, _id: -1 };
    case "created_asc":
      return { createdAt: 1, updatedAt: 1, _id: 1 };
    case "name_asc":
      return { _sortName: 1, updatedAt: -1, _id: 1 };
    case "name_desc":
      return { _sortName: -1, updatedAt: -1, _id: -1 };
    case "updated_desc":
      return { updatedAt: -1, createdAt: -1, _id: -1 };
    default:
      return { _reviewPriority: 1, updatedAt: -1, _id: -1 };
  }
}

export const photographerDal = {
  async create(
    data: CreatePhotographerData,
    session?: DBClient,
  ): Promise<PhotographerRecord | null> {
    const doc: PhotographerDoc = {
      ...primaryKeyFields(),
      ...timestampFields(),
      slug: null,
      name: null,
      avatar: null,
      bio: null,
      instagramReelUrl: null,
      youtubeVideoUrl: null,
      locationCity: null,
      locationCountry: "india",
      experienceYears: null,
      onboardingStep: 1,
      isPublished: false,
      isFeatured: false,
      status: "draft",
      rejectionReason: null,
      reviewedBy: null,
      reviewedAt: null,
      ...definedFields(data),
    };

    await collections.photographer.insertOne(doc, { session });
    await syncStudioOwnerName(doc.userId, doc.name, null, session);

    return toPhotographerRecord(doc);
  },

  async getById(
    id: string,
    session?: DBClient,
  ): Promise<PhotographerRecord | null> {
    const doc = await collections.photographer.findOne(
      { _id: id },
      { session },
    );

    return doc ? toPhotographerRecord(doc) : null;
  },

  async getByUserId(
    userId: string,
    session?: DBClient,
  ): Promise<PhotographerRecord | null> {
    const doc = await collections.photographer.findOne({ userId }, { session });

    return doc ? toPhotographerRecord(doc) : null;
  },

  async getBySlug(
    slug: string,
    session?: DBClient,
  ): Promise<PhotographerRecord | null> {
    const doc = await collections.photographer.findOne({ slug }, { session });

    return doc ? toPhotographerRecord(doc) : null;
  },

  async getAll(session?: DBClient): Promise<PhotographerRecord[]> {
    const docs = await collections.photographer
      .find({}, { session })
      .sort({ createdAt: -1 })
      .toArray();

    return docs.map(toPhotographerRecord);
  },

  async getPublished(session?: DBClient): Promise<PhotographerRecord[]> {
    const docs = await collections.photographer
      .find({ isPublished: true }, { session })
      .sort({ createdAt: -1 })
      .toArray();

    return docs.map(toPhotographerRecord);
  },

  async getFeaturedPublished(
    session?: DBClient,
  ): Promise<PhotographerRecord[]> {
    const docs = await collections.photographer
      .find({ isPublished: true, isFeatured: true }, { session })
      .sort({ updatedAt: -1 })
      .toArray();

    return docs.map(toPhotographerRecord);
  },

  async countPublishedExploreList(
    filters: PublicPhotographerExploreListFilters = {},
    session?: DBClient,
  ): Promise<number> {
    const filter = buildPublicPhotographerExploreFilter(filters);

    if (!filter) {
      return 0;
    }

    return collections.photographer.countDocuments(filter, { session });
  },

  async getPublishedExplorePage(
    {
      experience,
      limit,
      location,
      offset,
      photographerIds,
      excludePhotographerIds,
      query,
      sort = DEFAULT_PUBLIC_PHOTOGRAPHER_EXPLORE_SORT,
      orderByIds,
    }: PublicPhotographerExplorePageQuery,
    session?: DBClient,
  ): Promise<PhotographerRecord[]> {
    const filter = buildPublicPhotographerExploreFilter({
      experience,
      location,
      photographerIds,
      excludePhotographerIds,
      query,
    });

    if (!filter) {
      return [];
    }

    const docs = await collections.photographer
      .aggregate<PhotographerDoc>(
        [
          { $match: filter },
          // lower(coalesce(name, ''))
          {
            $addFields: {
              _sortName: { $toLower: { $ifNull: ["$name", ""] } },
              ...(orderByIds
                ? { _rank: { $indexOfArray: [orderByIds, "$_id"] } }
                : {}),
            },
          },
          {
            $sort: orderByIds
              ? { _rank: 1, _id: 1 }
              : getPublicExploreSort(sort as PublicPhotographerExploreSort),
          },
          { $skip: offset },
          { $limit: limit },
          { $project: { _sortName: 0, ...(orderByIds ? { _rank: 0 } : {}) } },
        ],
        { collation: textSortCollation, session },
      )
      .toArray();

    return docs.map(toPhotographerRecord);
  },

  async getPublishedByIds(
    ids: string[],
    session?: DBClient,
  ): Promise<PhotographerRecord[]> {
    if (ids.length === 0) {
      return [];
    }

    const docs = await collections.photographer
      .find({ _id: { $in: ids }, isPublished: true }, { session })
      .toArray();
    const rowMap = new Map(
      docs.map((doc) => [doc._id, toPhotographerRecord(doc)]),
    );

    return ids.flatMap((id) => {
      const record = rowMap.get(id);
      return record ? [record] : [];
    });
  },

  async countAdminList(
    filters: AdminPhotographerListFilters = {},
    session?: DBClient,
  ): Promise<number> {
    const [result] = await collections.photographer
      .aggregate<{ count: number }>(
        [...buildAdminPhotographerListStages(filters), { $count: "count" }],
        { session },
      )
      .toArray();

    return result?.count ?? 0;
  },

  async getAdminListPage(
    {
      limit,
      offset,
      query,
      sort = "review_queue",
      status = "all",
      city,
      onboardingStep,
      createdFrom,
      createdTo,
      stale,
      photographerIds,
    }: AdminPhotographerListQuery,
    session?: DBClient,
  ): Promise<AdminPhotographerListRow[]> {
    const normalizedStatus = { $ifNull: ["$status", "draft"] };
    const filters = {
      query,
      status,
      city,
      onboardingStep,
      createdFrom,
      createdTo,
      stale,
      photographerIds,
    };

    return collections.photographer
      .aggregate<AdminPhotographerListRow>(
        [
          ...buildAdminPhotographerListStages(filters),
          {
            $addFields: {
              _reviewPriority: {
                $switch: {
                  branches: reviewQueuePriority.map(([value, priority]) => ({
                    case: { $eq: [normalizedStatus, value] },
                    // biome-ignore lint/suspicious/noThenProperty: MongoDB $switch branch syntax
                    then: priority,
                  })),
                  default: reviewQueueDefaultPriority,
                },
              },
              // coalesce(name, '')
              _sortName: { $ifNull: ["$name", ""] },
            },
          },
          { $sort: getAdminListSort(sort) },
          { $skip: offset },
          { $limit: limit },
          {
            $project: {
              _id: 0,
              id: "$_id",
              userId: 1,
              name: { $ifNull: ["$name", null] },
              avatar: { $ifNull: ["$avatar", null] },
              locationCity: { $ifNull: ["$locationCity", null] },
              onboardingStep: 1,
              isPublished: 1,
              isFeatured: 1,
              status: { $ifNull: ["$status", null] },
              rejectionReason: { $ifNull: ["$rejectionReason", null] },
              reviewedAt: { $ifNull: ["$reviewedAt", null] },
              createdAt: 1,
              updatedAt: 1,
              contactEmail: { $ifNull: ["$contact.email", null] },
              contactEmailVerified: {
                $ifNull: ["$contact.emailVerified", null],
              },
              contactPhone: { $ifNull: ["$contact.phone", null] },
              contactIsPublic: { $ifNull: ["$contact.isPublic", null] },
            },
          },
        ],
        { collation: textSortCollation, session },
      )
      .toArray();
  },

  async updateById(
    id: string,
    data: UpdatePhotographerData,
    session?: DBClient,
  ): Promise<PhotographerRecord | null> {
    const before = data.name
      ? await collections.photographer.findOne(
          { _id: id },
          { projection: { name: 1 }, session },
        )
      : null;
    const doc = await collections.photographer.findOneAndUpdate(
      { _id: id },
      {
        $set: {
          ...definedFields(data),
          updatedAt: new Date(),
        },
      },
      { returnDocument: "after", session },
    );

    if (doc && before && before.name !== doc.name) {
      await syncStudioOwnerName(doc.userId, doc.name, before.name, session);
    }

    return doc ? toPhotographerRecord(doc) : null;
  },

  async deleteById(
    id: string,
    session?: DBClient,
  ): Promise<PhotographerRecord | null> {
    const doc = await collections.photographer.findOneAndDelete(
      { _id: id },
      { session },
    );

    return doc ? toPhotographerRecord(doc) : null;
  },

  /**
   * Takes a write lock on the photographer document for the rest of the
   * transaction - the `SELECT ... FOR UPDATE` equivalent. Concurrent
   * transactions touching the same document hit a write conflict and are
   * retried by `withTransaction`.
   */
  async lockById(id: string, session: DBClient) {
    await collections.photographer.updateOne(
      { _id: id },
      { $inc: { _lock: 1 } },
      { session },
    );
  },

  async getDashboardTotals(
    { since }: { since: Date },
    session?: DBClient,
  ): Promise<{
    total: number;
    published: number;
    featured: number;
    avgReviewTurnaroundDays: number | null;
  }> {
    const [result] = await collections.photographer
      .aggregate<{
        total: number;
        published: number;
        featured: number;
        avgReviewTurnaroundDays: number | null;
      }>(
        [
          {
            $group: {
              _id: null,
              total: { $sum: 1 },
              published: { $sum: { $cond: ["$isPublished", 1, 0] } },
              featured: { $sum: { $cond: ["$isFeatured", 1, 0] } },
              // avg((reviewed_at - created_at) in days) filter (where reviewed
              // and created since) - $avg skips the nulls, like the filter.
              avgReviewTurnaroundDays: {
                $avg: {
                  $cond: [
                    {
                      $and: [
                        { $ne: [{ $ifNull: ["$reviewedAt", null] }, null] },
                        { $gte: ["$createdAt", since] },
                      ],
                    },
                    {
                      $divide: [
                        { $subtract: ["$reviewedAt", "$createdAt"] },
                        86_400_000,
                      ],
                    },
                    null,
                  ],
                },
              },
            },
          },
          { $project: { _id: 0 } },
        ],
        { session },
      )
      .toArray();

    return (
      result ?? {
        total: 0,
        published: 0,
        featured: 0,
        avgReviewTurnaroundDays: null,
      }
    );
  },

  async getStatusCounts(
    session?: DBClient,
  ): Promise<{ status: PhotographerWorkflowStatus; count: number }[]> {
    return collections.photographer
      .aggregate<{ status: PhotographerWorkflowStatus; count: number }>(
        [
          {
            $group: {
              _id: { $ifNull: ["$status", "draft"] },
              count: { $sum: 1 },
            },
          },
          { $project: { _id: 0, status: "$_id", count: 1 } },
        ],
        { session },
      )
      .toArray();
  },

  async getCityCounts(
    limit: number,
    session?: DBClient,
  ): Promise<{ city: string; count: number }[]> {
    const rows = await collections.photographer
      .aggregate<{ city: string | null; count: number }>(
        [
          { $match: { locationCity: { $ne: null } } },
          { $group: { _id: "$locationCity", count: { $sum: 1 } } },
          // Ties are unordered in Postgres too; sort by name to be stable.
          { $sort: { count: -1, _id: 1 } },
          { $limit: limit },
          { $project: { _id: 0, city: "$_id", count: 1 } },
        ],
        { session },
      )
      .toArray();

    return rows.map((row) => ({
      city: row.city ?? "Unknown",
      count: row.count,
    }));
  },

  async getOnboardingStepCounts(
    session?: DBClient,
  ): Promise<{ step: PhotographerRecord["onboardingStep"]; count: number }[]> {
    return collections.photographer
      .aggregate<{ step: PhotographerRecord["onboardingStep"]; count: number }>(
        [
          { $match: { $or: [{ status: "draft" }, { status: null }] } },
          { $group: { _id: "$onboardingStep", count: { $sum: 1 } } },
          { $sort: { _id: 1 } },
          { $project: { _id: 0, step: "$_id", count: 1 } },
        ],
        { session },
      )
      .toArray();
  },

  async getSignupSeries(
    { bucket, since }: { bucket: DashboardTimeBucket; since: Date },
    session?: DBClient,
  ): Promise<DashboardSeriesPoint[]> {
    return collections.photographer
      .aggregate<DashboardSeriesPoint>(
        [
          { $match: { createdAt: { $gte: since } } },
          ...seriesStages(bucket, "createdAt"),
        ],
        { session },
      )
      .toArray();
  },

  async getRecentlyCreated(
    limit: number,
    session?: DBClient,
  ): Promise<PhotographerRecord[]> {
    const docs = await collections.photographer
      .find({}, { session })
      .sort({ createdAt: -1 })
      .limit(limit)
      .toArray();

    return docs.map(toPhotographerRecord);
  },

  async getRecentlyReviewed(
    limit: number,
    session?: DBClient,
  ): Promise<PhotographerRecord[]> {
    const docs = await collections.photographer
      .find({ reviewedAt: { $ne: null } }, { session })
      .sort({ reviewedAt: -1 })
      .limit(limit)
      .toArray();

    return docs.map(toPhotographerRecord);
  },
};
