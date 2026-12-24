import "server-only";

import { customAlphabet } from "nanoid";
import { env } from "@/lib/env";
import { shootTypeLabels } from "@/lib/studio";
import { collections } from "@/server/db";
import { studioProjectDal } from "@/server/db/dal/studio";
import { newId, timestampFields } from "@/server/db/helpers/base-column";
import { BadRequestError, NotFoundError } from "@/server/db/helpers/errors";
import {
  isDuplicateKeyError,
  type RecordOf,
  toRecord,
} from "@/server/db/helpers/mongo";
import type { PhotographerReviewDoc } from "@/server/db/schema";
import { requireStudio } from "@/server/services/studio";
import {
  notifyClient,
  notifyStudioOwner,
} from "@/server/services/studio-notify";
import type { ReviewSubmitInput } from "@/zod/schema/review";

export type ReviewRecord = RecordOf<PhotographerReviewDoc>;

const newToken = customAlphabet("0123456789abcdefghijklmnopqrstuvwxyz", 24);

function appUrl(path: string) {
  return `${env.NEXT_PUBLIC_BASE_URL.replace(/\/$/, "")}${path}`;
}

export function reviewLink(token: string) {
  return appUrl(`/review/${token}`);
}

/** The studio owner's public listing; reviews show on it. */
async function photographerForStudio(studioId: string) {
  const studio = await collections.studio.findOne(
    { _id: studioId },
    { projection: { ownerId: 1, name: 1 } },
  );
  if (!studio) return null;
  const photographer = await collections.photographer.findOne(
    { userId: studio.ownerId },
    { projection: { _id: 1, name: 1, slug: 1, isPublished: 1 } },
  );
  return photographer ? { studio, photographer } : null;
}

/**
 * Creates (or returns) the one review request for a project. Safe to call
 * twice: the unique project index keeps a single request.
 */
async function ensureReviewRequest(studioId: string, projectId: string) {
  const existing = await collections.photographerReview.findOne({ projectId });
  if (existing) return existing;

  const owner = await photographerForStudio(studioId);
  if (!owner) {
    throw new BadRequestError(
      "List your profile on Photographers4U first. Reviews show on it.",
    );
  }
  const project = await studioProjectDal.get(studioId, projectId);
  if (!project) throw new NotFoundError("Project not found.");

  const doc: PhotographerReviewDoc = {
    _id: newId(),
    photographerId: owner.photographer._id,
    studioId,
    projectId,
    token: newToken(),
    clientName: project.clientName,
    clientEmail: project.clientEmail,
    displayName: null,
    shootType: project.type,
    rating: null,
    text: null,
    status: "requested",
    reply: null,
    repliedAt: null,
    requestedAt: new Date(),
    emailedAt: null,
    submittedAt: null,
    hiddenReason: null,
    moderatedBy: null,
    ...timestampFields(),
  };
  try {
    await collections.photographerReview.insertOne(doc);
    return doc;
  } catch (error) {
    if (!isDuplicateKeyError(error)) throw error;
    const raced = await collections.photographerReview.findOne({ projectId });
    if (!raced) throw error;
    return raced;
  }
}

/** Emails the review link once; returns whether it was sent now. */
async function emailReviewRequest(
  doc: PhotographerReviewDoc,
  studioName: string,
) {
  if (!doc.clientEmail || doc.emailedAt || doc.status !== "requested") {
    return false;
  }
  const claimed = await collections.photographerReview.updateOne(
    { _id: doc._id, emailedAt: null },
    { $set: { emailedAt: new Date() } },
  );
  if (claimed.modifiedCount === 0) return false;
  await notifyClient(doc.clientEmail, {
    email: {
      subject: `How was your experience with ${studioName}?`,
      preview: "A 1-minute review helps other families choose",
      heading: `Rate ${studioName}`,
      lines: [
        `Hi ${doc.clientName},`,
        `Thank you for choosing ${studioName}. Could you take a minute to share how it went? Your review helps other couples and families find the right photographer.`,
      ],
      cta: { label: "Write a review", url: reviewLink(doc.token) },
      footnote: "Sent by Photographers4U on behalf of the studio.",
    },
  });
  return true;
}

/** Studio taps "Ask for a review" on a project. */
export async function requestReview(userId: string, projectId: string) {
  const studio = await requireStudio(userId);
  const doc = await ensureReviewRequest(studio.id, projectId);
  const emailed = await emailReviewRequest(doc, studio.name);
  return {
    review: toRecord(doc),
    link: reviewLink(doc.token),
    emailed,
  };
}

export async function getProjectReview(studioId: string, projectId: string) {
  const doc = await collections.photographerReview.findOne({
    studioId,
    projectId,
  });
  return doc ? { ...toRecord(doc), link: reviewLink(doc.token) } : null;
}

// ---------------------------------------------------------------------------
// Client side
// ---------------------------------------------------------------------------

export async function getReviewForClient(token: string) {
  const doc = await collections.photographerReview.findOne({ token });
  if (!doc) return null;
  const owner = await photographerForStudio(doc.studioId);
  return {
    status: doc.status,
    clientName: doc.clientName,
    shootType: doc.shootType,
    rating: doc.rating,
    text: doc.text,
    studioName: owner?.studio.name ?? "your photographer",
    photographerName: owner?.photographer.name ?? null,
    profileSlug: owner?.photographer.isPublished
      ? owner.photographer.slug
      : null,
  };
}

export async function submitReview(token: string, input: ReviewSubmitInput) {
  const now = new Date();
  // Only an open request can be answered, and only once.
  const doc = await collections.photographerReview.findOneAndUpdate(
    { token, status: "requested" },
    {
      $set: {
        rating: input.rating,
        text: input.text,
        displayName: input.displayName,
        status: "published",
        submittedAt: now,
        updatedAt: now,
      },
    },
    { returnDocument: "after" },
  );
  if (!doc) {
    throw new BadRequestError("This review link has already been used.");
  }
  await recomputeRating(doc.photographerId);
  await notifyStudioOwner(
    doc.studioId,
    {
      type: "review_received",
      title: `${doc.clientName} left you ${input.rating}★`,
      body: input.text.slice(0, 140),
      link: "/studio/reviews",
    },
    {
      email: {
        subject: `New ${input.rating}★ review from ${doc.clientName}`,
        preview: input.text.slice(0, 120),
        heading: "You have a new review",
        lines: [
          `${doc.clientName} rated you ${input.rating} out of 5:`,
          `“${input.text}”`,
          "It's live on your Photographers4U profile. A short thank-you reply goes a long way.",
        ],
        cta: { label: "Reply to the review", url: appUrl("/studio/reviews") },
      },
    },
  );
  return toRecord(doc);
}

// ---------------------------------------------------------------------------
// Ratings and public display
// ---------------------------------------------------------------------------

/** Keeps photographer.ratingAvg / ratingCount equal to published reviews. */
export async function recomputeRating(photographerId: string) {
  const [row] = await collections.photographerReview
    .aggregate<{ avg: number; count: number }>([
      { $match: { photographerId, status: "published" } },
      { $group: { _id: null, avg: { $avg: "$rating" }, count: { $sum: 1 } } },
    ])
    .toArray();
  await collections.photographer.updateOne(
    { _id: photographerId },
    {
      $set: {
        ratingAvg: row ? Math.round(row.avg * 10) / 10 : null,
        ratingCount: row?.count ?? 0,
      },
    },
  );
}

export async function getPublicReviews(photographerId: string, limit = 20) {
  const [docs, summary] = await Promise.all([
    collections.photographerReview
      .find({ photographerId, status: "published" })
      .sort({ submittedAt: -1 })
      .limit(limit)
      .toArray(),
    collections.photographerReview
      .aggregate<{ _id: number; count: number }>([
        { $match: { photographerId, status: "published" } },
        { $group: { _id: "$rating", count: { $sum: 1 } } },
      ])
      .toArray(),
  ]);
  const breakdown = [5, 4, 3, 2, 1].map((stars) => ({
    stars,
    count: summary.find((row) => row._id === stars)?.count ?? 0,
  }));
  const count = breakdown.reduce((sum, row) => sum + row.count, 0);
  const average = count
    ? Math.round(
        (breakdown.reduce((sum, row) => sum + row.stars * row.count, 0) /
          count) *
          10,
      ) / 10
    : null;
  return {
    average,
    count,
    breakdown,
    reviews: docs.map((doc) => ({
      id: doc._id,
      rating: doc.rating ?? 0,
      text: doc.text ?? "",
      name: doc.displayName || doc.clientName,
      shoot: doc.shootType
        ? ((shootTypeLabels as Record<string, string>)[doc.shootType] ?? null)
        : null,
      submittedAt: doc.submittedAt ?? doc.createdAt,
      reply: doc.reply,
    })),
  };
}

export type PublicReviews = Awaited<ReturnType<typeof getPublicReviews>>;

// ---------------------------------------------------------------------------
// Studio and admin
// ---------------------------------------------------------------------------

export async function listStudioReviews(studioId: string, limit = 200) {
  const docs = await collections.photographerReview
    .find({ studioId })
    .sort({ createdAt: -1 })
    .limit(limit)
    .toArray();
  return docs.map((doc) => ({ ...toRecord(doc), link: reviewLink(doc.token) }));
}

export async function replyToReview(
  userId: string,
  id: string,
  reply: string | null,
) {
  const studio = await requireStudio(userId);
  const doc = await collections.photographerReview.findOneAndUpdate(
    { _id: id, studioId: studio.id, status: { $ne: "requested" } },
    {
      $set: {
        reply,
        repliedAt: reply ? new Date() : null,
        updatedAt: new Date(),
      },
    },
    { returnDocument: "after" },
  );
  if (!doc) throw new NotFoundError("Review not found.");
  return toRecord(doc);
}

export async function listReviewsForAdmin(
  filters: { status?: "published" | "hidden"; limit?: number } = {},
) {
  const docs = await collections.photographerReview
    .find({ status: filters.status ?? { $in: ["published", "hidden"] } })
    .sort({ submittedAt: -1 })
    .limit(Math.min(filters.limit ?? 100, 1000))
    .toArray();
  const photographerIds = [...new Set(docs.map((doc) => doc.photographerId))];
  const photographers = await collections.photographer
    .find(
      { _id: { $in: photographerIds } },
      { projection: { name: 1, slug: 1 } },
    )
    .toArray();
  const byId = new Map(photographers.map((p) => [p._id, p]));
  return docs.map((doc) => ({
    ...toRecord(doc),
    photographerName: byId.get(doc.photographerId)?.name ?? "Unknown",
    photographerSlug: byId.get(doc.photographerId)?.slug ?? null,
  }));
}

export async function moderateReview(
  adminUserId: string,
  id: string,
  status: "published" | "hidden",
  reason: string | null,
) {
  const doc = await collections.photographerReview.findOneAndUpdate(
    { _id: id, status: { $ne: "requested" } },
    {
      $set: {
        status,
        hiddenReason: status === "hidden" ? reason : null,
        moderatedBy: adminUserId,
        updatedAt: new Date(),
      },
    },
    { returnDocument: "after" },
  );
  if (!doc) throw new NotFoundError("Review not found.");
  await recomputeRating(doc.photographerId);
  return toRecord(doc);
}

/** Days after a project is completed before the review email goes out. */
const REQUEST_AFTER_DAYS = 3;
/** Older completed projects are skipped, so turning this on doesn't blast. */
const REQUEST_WINDOW_DAYS = 30;

/**
 * Daily: asks clients for a review a few days after their project is marked
 * completed. One request per project, emailed once.
 */
export async function runReviewRequests() {
  const day = 24 * 60 * 60 * 1000;
  const now = Date.now();
  const projects = await collections.studioProject
    .find(
      {
        status: "completed",
        clientEmail: { $nin: [null, ""] },
        updatedAt: {
          $lte: new Date(now - REQUEST_AFTER_DAYS * day),
          $gte: new Date(now - REQUEST_WINDOW_DAYS * day),
        },
      },
      { projection: { _id: 1, studioId: 1 } },
    )
    .limit(500)
    .toArray();
  if (projects.length === 0) return { candidates: 0, emailed: 0 };

  const asked = new Set(
    (
      await collections.photographerReview
        .find(
          { projectId: { $in: projects.map((p) => p._id) } },
          { projection: { projectId: 1 } },
        )
        .toArray()
    ).map((row) => row.projectId),
  );

  let emailed = 0;
  for (const project of projects) {
    if (asked.has(project._id)) continue;
    const owner = await photographerForStudio(project.studioId);
    // Studios without a public listing have nowhere to show reviews.
    if (!owner?.photographer.isPublished) continue;
    try {
      const doc = await ensureReviewRequest(project.studioId, project._id);
      if (await emailReviewRequest(doc, owner.studio.name)) emailed += 1;
    } catch (error) {
      console.error("[reviews] request failed", project._id, error);
    }
  }
  return { candidates: projects.length, emailed };
}
