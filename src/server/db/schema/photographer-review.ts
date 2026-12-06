import { type ReviewStatus, reviewStatusValues } from "@/zod/schema/review";
import type { PrimaryKeyFields, TimestampFields } from "../helpers/base-column";
import { collectionName } from "../helpers/create-table";
import {
  defineCollection,
  enumField,
  field,
  jsonSchema,
  nullableField,
} from "../helpers/mongo";

export type PhotographerReviewDoc = PrimaryKeyFields &
  TimestampFields & {
    photographerId: string;
    studioId: string;
    /** One review per booking. */
    projectId: string;
    /** Secret for the client's /review/[token] link. */
    token: string;
    clientName: string;
    clientEmail: string | null;
    /** Shown publicly; the client can shorten it ("Priya S."). */
    displayName: string | null;
    shootType: string | null;
    rating: number | null;
    text: string | null;
    status: ReviewStatus;
    reply: string | null;
    repliedAt: Date | null;
    requestedAt: Date;
    /** When the request email went out (null = link shared by hand only). */
    emailedAt: Date | null;
    submittedAt: Date | null;
    hiddenReason: string | null;
    moderatedBy: string | null;
  };

export const photographerReview = defineCollection({
  name: collectionName("photographer_review"),
  validator: jsonSchema(
    [
      "photographerId",
      "studioId",
      "projectId",
      "token",
      "status",
      "requestedAt",
    ],
    {
      photographerId: field("string"),
      studioId: field("string"),
      projectId: field("string"),
      token: field("string"),
      status: enumField(reviewStatusValues),
      rating: nullableField(["int", "long"]),
      text: nullableField("string"),
      requestedAt: field("date"),
      createdAt: field("date"),
      updatedAt: field("date"),
    },
  ),
  indexes: [
    {
      key: { token: 1 },
      name: "photographer_review_token_unique",
      unique: true,
    },
    {
      key: { projectId: 1 },
      name: "photographer_review_project_unique",
      unique: true,
    },
    {
      key: { photographerId: 1, status: 1, submittedAt: -1 },
      name: "photographer_review_public_idx",
    },
    {
      key: { studioId: 1, createdAt: -1 },
      name: "photographer_review_studio_idx",
    },
    {
      key: { status: 1, submittedAt: -1 },
      name: "photographer_review_admin_idx",
    },
  ],
});
