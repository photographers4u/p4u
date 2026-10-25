import { collections } from "../../src/server/db";
import { COLLECTIONS } from "../../src/server/db/schema";

export type PhotographerUploadCountRow = {
  id: string;
  instagramReelUrl: string | null;
  avatar: string | null;
  uploadCount: number;
};

/**
 * Every photographer with its upload count - replaces the
 * `select p.*, (select count(*) from app_photographer_upload ...)` query the
 * Instagram import scripts shared.
 */
export async function getPhotographerUploadCounts() {
  return collections.photographer
    .aggregate<PhotographerUploadCountRow>([
      {
        $lookup: {
          from: COLLECTIONS.photographerUpload,
          localField: "_id",
          foreignField: "photographerId",
          pipeline: [{ $count: "count" }],
          as: "uploads",
        },
      },
      {
        $project: {
          _id: 0,
          id: "$_id",
          instagramReelUrl: { $ifNull: ["$instagramReelUrl", null] },
          avatar: { $ifNull: ["$avatar", null] },
          uploadCount: { $ifNull: [{ $first: "$uploads.count" }, 0] },
        },
      },
    ])
    .toArray();
}
