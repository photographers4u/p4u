import { getSearchBoosts } from "@/server/services/billing";
import "server-only";

import { collections } from "@/server/db";
import {
  getHealthRows,
  type HealthRow,
  profileChecks,
  profileScore,
} from "@/server/services/admin-photographer-overview";

/**
 * Search order for "Recommended". Each part is 0..1; the weights say how much
 * it moves a photographer up. Kept simple so the studio-side tips can explain
 * it in plain words.
 */
export const RANK_WEIGHTS = {
  profile: 0.35,
  rating: 0.25,
  responsiveness: 0.2,
  activity: 0.15,
  /** Paid-plan boost: the plan's searchBoost entitlement (0–1). */
  boost: 0.05,
} as const;

/** Bayesian prior: new profiles start as if they had 3 reviews of 4★. */
const PRIOR_REVIEWS = 3;
const PRIOR_RATING = 4;
const DAY = 864e5;

export type RankInputs = {
  profile: number;
  ratingAvg: number | null;
  ratingCount: number;
  /** Share of P4U enquiries answered (moved off "new"); null = no enquiries. */
  answered: number | null;
  lastActiveAt: Date | null;
  boost: number;
};

export function rankParts(input: RankInputs, now = Date.now()) {
  const count = input.ratingCount;
  const bayes =
    (PRIOR_REVIEWS * PRIOR_RATING + (input.ratingAvg ?? 0) * count) /
    (PRIOR_REVIEWS + count);
  const rating = (bayes - 1) / 4;
  // No enquiries yet is neutral, not bad.
  const responsiveness = input.answered ?? 0.6;
  const days = input.lastActiveAt
    ? (now - input.lastActiveAt.getTime()) / DAY
    : 365;
  const activity = days <= 30 ? 1 : days >= 180 ? 0 : 1 - (days - 30) / 150;
  return {
    profile: input.profile,
    rating,
    responsiveness,
    activity,
    boost: Math.max(0, Math.min(1, input.boost)),
  };
}

export function rankScore(input: RankInputs, now = Date.now()) {
  const parts = rankParts(input, now);
  const total =
    parts.profile * RANK_WEIGHTS.profile +
    parts.rating * RANK_WEIGHTS.rating +
    parts.responsiveness * RANK_WEIGHTS.responsiveness +
    parts.activity * RANK_WEIGHTS.activity +
    parts.boost * RANK_WEIGHTS.boost;
  return Math.round(total * 1000) / 10;
}

/** Answered share of P4U enquiries from the last 90 days, by studio. */
async function answeredByStudio(studioIds: string[]) {
  const now = Date.now();
  const rows = await collections.studioEnquiry
    .aggregate<{ _id: string; total: number; answered: number }>([
      {
        $match: {
          studioId: { $in: studioIds },
          channel: { $in: ["p4u_profile", "p4u_call", "landing_page"] },
          // Give studios two days before an enquiry counts.
          receivedAt: {
            $gte: new Date(now - 90 * DAY),
            $lt: new Date(now - 2 * DAY),
          },
        },
      },
      {
        $group: {
          _id: "$studioId",
          total: { $sum: 1 },
          answered: {
            $sum: {
              $cond: [
                {
                  $or: [
                    { $ne: ["$status", "new"] },
                    { $gt: [{ $size: { $ifNull: ["$followUps", []] } }, 0] },
                  ],
                },
                1,
                0,
              ],
            },
          },
        },
      },
    ])
    .toArray();
  return new Map(rows.map((row) => [row._id, row.answered / row.total]));
}

async function inputsFor(rows: HealthRow[]) {
  const studios = await collections.studio
    .find(
      { ownerId: { $in: rows.map((row) => row.userId) } },
      { projection: { _id: 1, ownerId: 1, updatedAt: 1 } },
    )
    .toArray();
  const studioByOwner = new Map(studios.map((s) => [s.ownerId, s]));
  const [answered, ratings, boosts] = await Promise.all([
    answeredByStudio(studios.map((s) => s._id)),
    collections.photographer
      .find(
        { _id: { $in: rows.map((row) => row._id) } },
        { projection: { ratingAvg: 1, ratingCount: 1 } },
      )
      .toArray(),
    getSearchBoosts(studios.map((s) => s._id)),
  ]);
  const ratingById = new Map(ratings.map((r) => [r._id, r]));
  return rows.map((row) => {
    const studio = studioByOwner.get(row.userId);
    const rating = ratingById.get(row._id);
    const lastActive = [row.updatedAt, studio?.updatedAt]
      .filter((d): d is Date => d instanceof Date)
      .sort((a, b) => b.getTime() - a.getTime())[0];
    const checks = profileChecks(row);
    const inputs: RankInputs = {
      profile: profileScore(checks),
      ratingAvg: rating?.ratingAvg ?? null,
      ratingCount: rating?.ratingCount ?? 0,
      answered: studio ? (answered.get(studio._id) ?? null) : null,
      lastActiveAt: lastActive ?? null,
      boost: studio ? (boosts.get(studio._id) ?? 0) : 0,
    };
    return { row, checks, inputs };
  });
}

/** Daily: recompute rankScore for every live profile. */
export async function runRankScores() {
  const rows = await getHealthRows({ isPublished: true });
  if (rows.length === 0) return { updated: 0 };
  const now = Date.now();
  const scored = await inputsFor(rows);
  const result = await collections.photographer.bulkWrite(
    scored.map(({ row, inputs }) => ({
      updateOne: {
        filter: { _id: row._id },
        update: { $set: { rankScore: rankScore(inputs, now) } },
      },
    })),
    { ordered: false },
  );
  return { updated: result.modifiedCount, scored: scored.length };
}

/** For the studio's "how to rank higher" card. */
export async function getRankingTips(photographerId: string) {
  const [row] = await getHealthRows({ _id: photographerId });
  if (!row) return null;
  const [{ checks, inputs }] = await inputsFor([row]);
  const parts = rankParts(inputs);
  return {
    score: rankScore(inputs),
    parts,
    checks,
    ratingCount: inputs.ratingCount,
    answered: inputs.answered,
  };
}

export type RankingTips = NonNullable<
  Awaited<ReturnType<typeof getRankingTips>>
>;
