import {
  CITIES,
  EXPERIENCE_YEARS,
  type ONBOARDING_STEPS,
} from "@/zod/helpers/enum";
import type {
  PrimaryKeyFields,
  ReviewFields,
  TimestampFields,
} from "../helpers/base-column";
import { collectionName } from "../helpers/create-table";
import {
  defineCollection,
  field,
  intField,
  jsonSchema,
  nullableEnumField,
  nullableField,
} from "../helpers/mongo";

export const experienceYearsEnum = EXPERIENCE_YEARS;
export const photographerCityEnum = CITIES;
export const photographerWorkflowStatusEnum = [
  "draft",
  "submitted",
  "approved",
  "rejected",
  "on_hold",
  "pending_verification",
] as const;
type OnboardingStep = (typeof ONBOARDING_STEPS)[number];

export type PhotographerDoc = PrimaryKeyFields &
  TimestampFields &
  Omit<ReviewFields, "status"> & {
    /** References `app_user._id` (unique, cascade delete). */
    userId: string;
    slug: string | null;
    name: string | null;
    avatar: string | null;
    bio: string | null;
    instagramReelUrl: string | null;
    youtubeVideoUrl: string | null;
    locationCity: (typeof CITIES)[number] | null;
    locationCountry: string;
    experienceYears: (typeof EXPERIENCE_YEARS)[number] | null;
    onboardingStep: OnboardingStep;
    isPublished: boolean;
    status: (typeof photographerWorkflowStatusEnum)[number] | null;
    isFeatured: boolean;
    /** Published client reviews (kept in step by the review service). */
    ratingAvg?: number | null;
    ratingCount?: number;
    /** Nightly ranking score for "Recommended" search order (0-100). */
    rankScore?: number;
    /** Row-lock counter (see `lockDocument`); stripped by `toRecord`. */
    _lock?: number;
  };

export const photographer = defineCollection({
  name: collectionName("photographer"),
  validator: jsonSchema(
    [
      "userId",
      "locationCountry",
      "onboardingStep",
      "isPublished",
      "isFeatured",
      "createdAt",
      "updatedAt",
    ],
    {
      userId: field("string"),
      slug: nullableField("string"),
      name: nullableField("string"),
      avatar: nullableField("string"),
      bio: nullableField("string"),
      instagramReelUrl: nullableField("string"),
      youtubeVideoUrl: nullableField("string"),
      locationCity: nullableEnumField(CITIES),
      locationCountry: field("string"),
      experienceYears: nullableEnumField(EXPERIENCE_YEARS),
      onboardingStep: intField(),
      isPublished: field("bool"),
      status: nullableEnumField(photographerWorkflowStatusEnum),
      isFeatured: field("bool"),
      rejectionReason: nullableField("string"),
      reviewedBy: nullableField("string"),
      reviewedAt: nullableField("date"),
      createdAt: field("date"),
      updatedAt: field("date"),
      _lock: field(["int", "long"]),
    },
  ),
  indexes: [
    { key: { userId: 1 }, name: "photographer_userId_unique", unique: true },
    {
      key: { slug: 1 },
      name: "photographer_slug_unique",
      unique: true,
      partialFilterExpression: { slug: { $type: "string" } },
    },
    {
      key: { isPublished: 1, createdAt: -1 },
      name: "photographer_published_created_idx",
    },
    {
      key: { isPublished: 1, rankScore: -1, createdAt: -1 },
      name: "photographer_published_rank_idx",
    },
    // Review inbox: profiles in one status, longest-waiting first.
    {
      key: { status: 1, updatedAt: 1 },
      name: "photographer_status_updated_idx",
    },
  ],
});
