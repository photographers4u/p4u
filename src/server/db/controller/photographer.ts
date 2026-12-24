import { env } from "@/lib/env";
import {
  canReviewPhotographerWithStatus,
  isApprovedPhotographer,
  isPhotographerSubmittedForReview,
} from "@/lib/photographer-status";
import { photographerReviewPhotoMinimum } from "@/lib/photographer-upload-config";
import type { PublicPhotographerExploreFilters } from "@/lib/public-photographer-explore";
import { PUBLIC_PHOTOGRAPHER_EXPLORE_PAGE_SIZE } from "@/lib/public-photographer-explore";
import { type DBClient, runAll, withTransaction } from "@/server/db";
import { notificationController } from "@/server/db/controller/notification";
import { photographerContactController } from "@/server/db/controller/photographer-contact";
import {
  type AdminPhotographerListRow,
  type PhotographerRecord,
  photographerDal,
} from "@/server/db/dal/photographer";
import { photographerContactDal } from "@/server/db/dal/photographer-contact";
import { photographerSpecialityDal } from "@/server/db/dal/photographer-speciality";
import { photographerUploadDal } from "@/server/db/dal/photographer-upload";
import { specialityDal } from "@/server/db/dal/speciality";
import {
  REVIEW_DECISION_ACTIONS,
  type StaffActor,
  staffActivityDal,
} from "@/server/db/dal/staff-activity";
import {
  getBusyPhotographerIds,
  getPhotographerIdsWithinBudget,
} from "@/server/db/dal/studio-availability";
import { userDal } from "@/server/db/dal/user";
import { deletePhotographerDependents } from "@/server/db/helpers/cascade";
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  InternalError,
  NotFoundError,
} from "@/server/db/helpers/errors";
import { isDuplicateKeyError } from "@/server/db/helpers/mongo";
import { email } from "@/server/email";
import { rankPhotographersByName } from "@/server/services/photographer-search";
import {
  ONBOARDING_STEPS,
  photographerSlugBaseFromName,
  photographerSlugSuffix,
} from "@/zod/helpers";
import type {
  AdminPhotographerListCityFilter,
  AdminPhotographerListOnboardingStepFilter,
  AdminPhotographerListSort,
  AdminPhotographerListStatusFilter,
  CreateAdminPhotographerInput,
  PhotographerOnboardingSpecialityInput,
  PhotographerOnboardingState,
  ReviewPhotographerInput,
  SavePhotographerAvatarStepInput,
  SavePhotographerOnboardingStepInput,
  UpdatePhotographerProfileInput,
} from "@/zod/schema/photographer";
import {
  adminPhotographerListSortValues as ADMIN_PHOTOGRAPHER_LIST_SORTS,
  adminPhotographerListStatusFilterValues as ADMIN_PHOTOGRAPHER_LIST_STATUS_FILTERS,
  DEFAULT_ADMIN_PHOTOGRAPHER_LIST_SORT,
  DEFAULT_ADMIN_PHOTOGRAPHER_LIST_STATUS,
} from "@/zod/schema/photographer";

const DEFAULT_LOCATION_COUNTRY = "india";
const PROFILE_ONBOARDING_STEP = ONBOARDING_STEPS[0];
const AVATAR_ONBOARDING_STEP = ONBOARDING_STEPS[1];
const SPECIALITIES_ONBOARDING_STEP = ONBOARDING_STEPS[2];
const REVIEW_PHOTOS_ONBOARDING_STEP = ONBOARDING_STEPS[3];
const CONTACT_ONBOARDING_STEP = ONBOARDING_STEPS[4];
const FINAL_ONBOARDING_STEP = CONTACT_ONBOARDING_STEP;
export const ADMIN_PHOTOGRAPHER_LIST_PAGE_SIZE = 20;
export {
  ADMIN_PHOTOGRAPHER_LIST_SORTS,
  ADMIN_PHOTOGRAPHER_LIST_STATUS_FILTERS,
  DEFAULT_ADMIN_PHOTOGRAPHER_LIST_SORT,
  DEFAULT_ADMIN_PHOTOGRAPHER_LIST_STATUS,
};
export type { AdminPhotographerListSort, AdminPhotographerListStatusFilter };

export type AdminPhotographerReviewEntry = {
  id: string;
  userId: string;
  slug: string | null;
  name: string | null;
  avatar: string | null;
  bio: string | null;
  instagramReelUrl: string | null;
  youtubeVideoUrl: string | null;
  locationCity: PhotographerRecord["locationCity"];
  locationCountry: string;
  experienceYears: PhotographerRecord["experienceYears"];
  onboardingStep: PhotographerOnboardingState["onboardingStep"];
  isPublished: boolean;
  isFeatured: boolean;
  status: PhotographerOnboardingState["status"];
  rejectionReason: string | null;
  reviewedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  contact: {
    email: string;
    emailVerified: boolean;
    phone: string;
    isPublic: boolean;
  } | null;
  specialities: Array<{
    id: string;
    name: string;
    startingPrice: number;
  }>;
  uploads: Array<{
    displayOrder: number;
    id: string;
    imageUrl: string;
    pinnedAt: string | null;
  }>;
  uploadsCount: number;
  portfolioPreview: string | null;
};
export type AdminPhotographerCreateResult = AdminPhotographerReviewEntry & {
  generatedPassword: string;
};
export type AdminPhotographerListEntry = {
  id: string;
  userId: string;
  name: string | null;
  avatar: string | null;
  locationCity: PhotographerRecord["locationCity"];
  onboardingStep: PhotographerOnboardingState["onboardingStep"];
  isPublished: boolean;
  isFeatured: boolean;
  status: PhotographerOnboardingState["status"];
  rejectionReason: string | null;
  reviewedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  contact: {
    email: string;
    emailVerified: boolean;
    phone: string;
    isPublic: boolean;
  } | null;
  specialitiesCount: number;
  uploadsCount: number;
  portfolioPreview: string | null;
};
export type AdminPhotographerEntriesPage = {
  entries: AdminPhotographerListEntry[];
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
};
export type PublicPhotographerListEntry = {
  avatar: string | null;
  bio: string | null;
  createdAt: Date;
  experienceYears: PhotographerRecord["experienceYears"];
  id: string;
  locationCity: PhotographerRecord["locationCity"];
  locationCountry: string;
  name: string | null;
  slug: string;
  status: PhotographerRecord["status"];
  updatedAt: Date;
};
export type PublicPhotographerExploreEntry = {
  avatar: string | null;
  experienceYears: PhotographerRecord["experienceYears"];
  id: string;
  locationCity: PhotographerRecord["locationCity"];
  locationCountry: string;
  name: string | null;
  remainingSpecialitiesCount: number;
  slug: string;
  specialities: string[];
  status: PhotographerRecord["status"];
  uploads: Array<{
    id: string;
    imageUrl: string;
  }>;
};
export type PublicPhotographerExplorePage = {
  photographers: PublicPhotographerExploreEntry[];
  hasMore: boolean;
  page: number;
  pageSize: number;
  totalCount: number;
};
export type PublicPhotographerDetail = PublicPhotographerListEntry & {
  contact: {
    email: string;
    phone: string;
  } | null;
  hasPublicContact: boolean;
  instagramReelUrl: string | null;
  specialities: Array<{
    id: string;
    name: string;
    startingPrice: number;
  }>;
  uploads: Array<{
    displayOrder: number;
    id: string;
    imageUrl: string;
    pinnedAt: string | null;
  }>;
  youtubeVideoUrl: string | null;
};

type PhotographerModerationState = Pick<PhotographerOnboardingState, "status">;
type PhotographerReviewNotification = {
  rejectionReason: string | undefined;
  reviewUrl: string;
  status: ReviewPhotographerInput["status"];
  submissionName: string;
  submissionType: string;
  userId: string;
};
type OnboardingStateContact = Awaited<
  ReturnType<
    typeof photographerContactController.getPhotographerContactByPhotographerId
  >
>;
type OnboardingStateSpecialities = Awaited<
  ReturnType<typeof photographerSpecialityDal.getByPhotographerId>
>;
type OnboardingStateUploads = Awaited<
  ReturnType<typeof photographerUploadDal.getByPhotographerId>
>;
type OnboardingStateDependencies = {
  contact?: OnboardingStateContact;
  specialities?: OnboardingStateSpecialities;
  uploads?: OnboardingStateUploads;
};
export type PhotographerPortfolioSnapshot = {
  contact: OnboardingStateContact;
  onboarding: PhotographerOnboardingState;
  photographer: PhotographerRecord;
};

function toPublicPhotographerListEntry(
  photographer: PhotographerRecord,
): PublicPhotographerListEntry | null {
  if (!photographer.slug) {
    return null;
  }

  return {
    id: photographer.id,
    slug: photographer.slug,
    name: photographer.name,
    avatar: photographer.avatar,
    bio: photographer.bio,
    locationCity: photographer.locationCity,
    locationCountry: photographer.locationCountry,
    experienceYears: photographer.experienceYears,
    status: photographer.status,
    createdAt: photographer.createdAt,
    updatedAt: photographer.updatedAt,
  };
}

function toPublicPhotographerExploreEntry(
  photographer: PhotographerRecord,
  specialities: Array<{
    name: string;
  }>,
  uploads: Array<{
    id: string;
    imageUrl: string;
  }>,
): PublicPhotographerExploreEntry | null {
  if (!photographer.slug) {
    return null;
  }

  const visibleSpecialities = specialities
    .slice(0, 3)
    .map((entry) => entry.name);

  return {
    id: photographer.id,
    slug: photographer.slug,
    name: photographer.name,
    avatar: photographer.avatar,
    experienceYears: photographer.experienceYears,
    locationCity: photographer.locationCity,
    locationCountry: photographer.locationCountry,
    specialities: visibleSpecialities,
    remainingSpecialitiesCount: Math.max(
      specialities.length - visibleSpecialities.length,
      0,
    ),
    status: photographer.status,
    uploads: uploads.slice(0, 3),
  };
}

function buildEmptyOnboardingState(): PhotographerOnboardingState {
  return {
    avatar: null,
    bio: null,
    contact: null,
    experienceYears: null,
    isPublished: false,
    locationCity: null,
    locationCountry: DEFAULT_LOCATION_COUNTRY,
    name: null,
    onboardingStep: ONBOARDING_STEPS[0],
    rejectionReason: null,
    status: "draft",
    specialities: [],
    uploads: [],
  };
}

function getProgressedOnboardingStep(
  currentStep: number,
  targetStep: number,
): (typeof ONBOARDING_STEPS)[number] {
  const progressedStep = Math.max(currentStep, targetStep);

  return ONBOARDING_STEPS.includes(
    progressedStep as (typeof ONBOARDING_STEPS)[number],
  )
    ? (progressedStep as (typeof ONBOARDING_STEPS)[number])
    : (targetStep as (typeof ONBOARDING_STEPS)[number]);
}

function normalizeOnboardingStep(
  step: number,
): (typeof ONBOARDING_STEPS)[number] {
  if (ONBOARDING_STEPS.includes(step as (typeof ONBOARDING_STEPS)[number])) {
    return step as (typeof ONBOARDING_STEPS)[number];
  }

  if (step > FINAL_ONBOARDING_STEP) {
    return FINAL_ONBOARDING_STEP;
  }

  return ONBOARDING_STEPS[0];
}

function hasChanges<
  TRecord extends Record<string, unknown>,
  TUpdate extends Record<string, unknown>,
>(record: TRecord, data: TUpdate) {
  return Object.entries(data).some(([key, value]) => record[key] !== value);
}

function normalizeSpecialities(
  input: PhotographerOnboardingSpecialityInput[],
): PhotographerOnboardingSpecialityInput[] {
  const uniqueSpecialities = new Map<string, number>();

  for (const speciality of input) {
    uniqueSpecialities.set(speciality.specialityId, speciality.startingPrice);
  }

  return Array.from(uniqueSpecialities.entries()).map(
    ([specialityId, startingPrice]) => ({
      specialityId,
      startingPrice,
    }),
  );
}

function normalizeProfileVideoUrl(
  value: string | null | undefined,
  fallback: string | null,
) {
  if (value === undefined) {
    return fallback;
  }

  return value?.trim() ? value.trim() : null;
}

function getDeterministicPhotographerSlugSuffix(attempt: number) {
  return attempt.toString(36).padStart(8, "0");
}

async function getPhotographerByUserIdOrThrow(
  userId: string,
  executor?: DBClient,
) {
  const photographer = await photographerDal.getByUserId(userId, executor);

  if (!photographer) {
    throw new NotFoundError("Photographer not found");
  }

  return photographer;
}

async function ensurePhotographerSlug(
  photographer: PhotographerRecord,
  executor?: DBClient,
  nameOverride?: string,
) {
  if (photographer.slug) {
    return photographer;
  }

  const name = nameOverride?.trim() || photographer.name?.trim();

  if (!name) {
    throw new BadRequestError(
      "Complete your profile details before continuing",
    );
  }
  const slugBase = photographerSlugBaseFromName(name);
  const attemptedSlugs = new Set<string>();

  for (let attempt = 0; ; attempt += 1) {
    const candidateSlug =
      attempt < 10
        ? `${slugBase}-${photographerSlugSuffix()}`
        : `${slugBase}-${getDeterministicPhotographerSlugSuffix(attempt - 10)}`;

    if (attemptedSlugs.has(candidateSlug)) {
      continue;
    }

    attemptedSlugs.add(candidateSlug);

    const existing = await photographerDal.getBySlug(candidateSlug, executor);

    if (existing && existing.id !== photographer.id) {
      continue;
    }

    try {
      return updatePhotographerRecord(
        photographer,
        {
          slug: candidateSlug,
        },
        executor,
      );
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        continue;
      }

      throw error;
    }
  }
}

async function ensurePhotographerByUserId(userId: string, executor?: DBClient) {
  const existing = await photographerDal.getByUserId(userId, executor);

  if (existing) {
    return existing;
  }

  const photographer = await photographerDal.create(
    {
      userId,
      isPublished: false,
      status: "draft",
    },
    executor,
  );

  if (!photographer) {
    throw new InternalError("Failed to create photographer onboarding draft");
  }

  await userDal.setRole(userId, "photographer", executor);

  return photographer;
}

async function updatePhotographerRecord(
  existing: PhotographerRecord,
  data: Partial<Omit<PhotographerRecord, "id" | "createdAt" | "updatedAt">>,
  executor?: DBClient,
) {
  if (!hasChanges(existing, data)) {
    return existing;
  }

  const photographer = await photographerDal.updateById(
    existing.id,
    data,
    executor,
  );

  if (!photographer) {
    throw new InternalError("Failed to update photographer");
  }

  return photographer;
}

async function syncPhotographerSpecialities(
  photographerId: string,
  input: PhotographerOnboardingSpecialityInput[],
  executor?: DBClient,
) {
  const normalizedSpecialities = normalizeSpecialities(input);
  const specialityIds = normalizedSpecialities.map(
    (speciality) => speciality.specialityId,
  );
  const existingSpecialities = await specialityDal.getByIds(
    specialityIds,
    executor,
  );

  if (existingSpecialities.length !== specialityIds.length) {
    throw new BadRequestError("Select valid specialities before continuing");
  }

  await photographerSpecialityDal.deleteAllByPhotographerId(
    photographerId,
    executor,
  );

  const photographerSpecialities = normalizedSpecialities.map((speciality) => {
    return {
      photographerId,
      specialityId: speciality.specialityId,
      startingPrice: speciality.startingPrice,
    };
  });

  await photographerSpecialityDal.createMany(
    photographerSpecialities,
    executor,
  );
}

async function assertReadyForPublication(
  photographer: PhotographerRecord,
  dependencies: Pick<
    OnboardingStateDependencies,
    "contact" | "specialities" | "uploads"
  > = {},
  executor?: DBClient,
) {
  const [contact, specialities, uploads] = await runAll(executor, [
    () =>
      dependencies.contact !== undefined
        ? dependencies.contact
        : photographerContactController.getPhotographerContactByPhotographerId(
            photographer.id,
            executor,
          ),
    () =>
      dependencies.specialities !== undefined
        ? dependencies.specialities
        : photographerSpecialityDal.getByPhotographerId(
            photographer.id,
            executor,
          ),
    () =>
      dependencies.uploads !== undefined
        ? dependencies.uploads
        : photographerUploadDal.getByPhotographerId(photographer.id, executor),
  ]);

  if (!photographer.avatar) {
    throw new BadRequestError(
      "Complete the avatar step before finishing onboarding",
    );
  }

  if (
    !photographer.name ||
    !photographer.locationCity ||
    !photographer.locationCountry ||
    !photographer.experienceYears
  ) {
    throw new BadRequestError(
      "Complete your profile details before finishing onboarding",
    );
  }

  if (specialities.length === 0) {
    throw new BadRequestError(
      "Enter a price for at least one speciality before finishing onboarding",
    );
  }

  if (uploads.length < photographerReviewPhotoMinimum) {
    throw new BadRequestError(
      `Upload at least ${photographerReviewPhotoMinimum} review photo before finishing onboarding`,
    );
  }

  if (!contact) {
    throw new BadRequestError(
      "Add your contact details before finishing onboarding",
    );
  }
}

async function buildOnboardingState(
  photographer: PhotographerRecord | null,
  executor?: DBClient,
  dependencies: OnboardingStateDependencies = {},
): Promise<PhotographerOnboardingState> {
  if (!photographer) {
    return buildEmptyOnboardingState();
  }

  const [contact, specialities, uploads] = await runAll(executor, [
    () =>
      dependencies.contact !== undefined
        ? dependencies.contact
        : photographerContactController.getPhotographerContactByPhotographerId(
            photographer.id,
            executor,
          ),
    () =>
      dependencies.specialities !== undefined
        ? dependencies.specialities
        : photographerSpecialityDal.getByPhotographerId(
            photographer.id,
            executor,
          ),
    () =>
      dependencies.uploads !== undefined
        ? dependencies.uploads
        : photographerUploadDal.getByPhotographerId(photographer.id, executor),
  ]);

  return {
    avatar: photographer.avatar,
    bio: photographer.bio,
    contact: contact
      ? {
          phone: contact.phone,
          email: contact.email,
          emailVerified: contact.emailVerified,
          isPublic: contact.isPublic,
        }
      : null,
    experienceYears: photographer.experienceYears,
    isPublished: photographer.isPublished,
    locationCity: photographer.locationCity,
    locationCountry: photographer.locationCountry,
    name: photographer.name,
    onboardingStep: normalizeOnboardingStep(photographer.onboardingStep),
    rejectionReason: photographer.rejectionReason,
    status: photographer.status ?? "draft",
    specialities: specialities.map((speciality) => ({
      specialityId: speciality.specialityId,
      startingPrice: speciality.startingPrice,
    })),
    uploads: uploads.map((upload) => ({
      displayOrder: upload.displayOrder,
      id: upload.id,
      imageUrl: upload.imageUrl,
      pinnedAt: upload.pinnedAt?.toISOString() ?? null,
    })),
  };
}

async function buildPublicPhotographer(
  photographer: PhotographerRecord,
  {
    includeContactDetails = false,
  }: {
    includeContactDetails?: boolean;
  } = {},
  executor?: DBClient,
): Promise<PublicPhotographerDetail> {
  const listing = toPublicPhotographerListEntry(photographer);

  if (!listing) {
    throw new NotFoundError("Photographer not found");
  }

  const [contact, specialities, uploads] = await runAll(executor, [
    () =>
      photographerContactController.getPhotographerContactByPhotographerId(
        photographer.id,
        executor,
      ),
    () =>
      photographerSpecialityDal.getByPhotographerId(photographer.id, executor),
    () => photographerUploadDal.getByPhotographerId(photographer.id, executor),
  ]);

  return {
    ...listing,
    contact:
      includeContactDetails && contact && contact.isPublic
        ? {
            email: contact.email,
            phone: contact.phone,
          }
        : null,
    hasPublicContact: contact?.isPublic ?? false,
    instagramReelUrl: photographer.instagramReelUrl,
    specialities: specialities.map((speciality) => ({
      id: speciality.specialityId,
      name: speciality.name,
      startingPrice: speciality.startingPrice,
    })),
    uploads: uploads.map((upload) => ({
      displayOrder: upload.displayOrder,
      id: upload.id,
      imageUrl: upload.imageUrl,
      pinnedAt: upload.pinnedAt?.toISOString() ?? null,
    })),
    youtubeVideoUrl: photographer.youtubeVideoUrl,
  };
}

function getPhotographerModerationState(
  photographer: PhotographerRecord,
): PhotographerModerationState {
  return {
    status: photographer.status ?? "draft",
  };
}

function groupRecordsByPhotographerId<
  TRecord extends { photographerId: string },
>(records: TRecord[]) {
  const recordsByPhotographerId = new Map<string, TRecord[]>();

  for (const record of records) {
    const existingRecords =
      recordsByPhotographerId.get(record.photographerId) ?? [];

    existingRecords.push(record);
    recordsByPhotographerId.set(record.photographerId, existingRecords);
  }

  return recordsByPhotographerId;
}

function buildAdminPhotographerListEntry(
  row: AdminPhotographerListRow,
  specialitiesCount: number,
  uploads: Array<{
    displayOrder: number;
    id: string;
    imageUrl: string;
  }>,
): AdminPhotographerListEntry {
  return {
    id: row.id,
    userId: row.userId,
    name: row.name,
    avatar: row.avatar,
    locationCity: row.locationCity,
    onboardingStep: normalizeOnboardingStep(row.onboardingStep),
    isPublished: row.isPublished,
    isFeatured: row.isFeatured,
    status: row.status ?? "draft",
    rejectionReason: row.rejectionReason,
    reviewedAt: row.reviewedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    contact: row.contactEmail
      ? {
          email: row.contactEmail,
          emailVerified: row.contactEmailVerified ?? false,
          phone: row.contactPhone ?? "",
          isPublic: row.contactIsPublic ?? false,
        }
      : null,
    specialitiesCount,
    uploadsCount: uploads.length,
    portfolioPreview: uploads[0]?.imageUrl ?? null,
  };
}

function assertApprovedPhotographerEditPermission(
  photographer: PhotographerRecord,
  surface: "contact" | "offerings" | "profile",
) {
  if (isApprovedPhotographer(photographer)) {
    return;
  }

  throw new ForbiddenError(
    `${
      surface.charAt(0).toUpperCase() + surface.slice(1)
    } updates are only available on approved photographer profiles.`,
  );
}

function getLockedResubmissionMessage(
  status: PhotographerOnboardingState["status"],
) {
  if (status === "rejected") {
    return "Rejected photographer profiles are locked until a resubmission flow is implemented.";
  }

  if (status === "on_hold") {
    return "On-hold photographer profiles are locked until a resubmission flow is implemented.";
  }

  return "Submitted photographer profiles can't be edited while review is pending.";
}

function assertPhotographerCanSaveOnboardingStep(
  photographer: PhotographerRecord,
  step: SavePhotographerOnboardingStepInput["step"],
) {
  if (isApprovedPhotographer(photographer)) {
    if (step === ONBOARDING_STEPS[2]) {
      return;
    }

    throw new ForbiddenError(
      step === ONBOARDING_STEPS[4]
        ? "Contact updates for approved photographer profiles must be made from the portfolio contact form."
        : "Approved photographer profiles can't use onboarding for profile edits.",
    );
  }

  const moderationState = getPhotographerModerationState(photographer);

  if (
    moderationState.status === "rejected" ||
    moderationState.status === "on_hold" ||
    isPhotographerSubmittedForReview(moderationState)
  ) {
    throw new ForbiddenError(
      getLockedResubmissionMessage(moderationState.status),
    );
  }
}

function getInvalidReviewTransitionMessage(state: PhotographerModerationState) {
  if (state.status === "draft") {
    return "Only submitted photographer profiles can be moderated.";
  }

  if (state.status === "pending_verification") {
    return "Imported photographer profiles can only be approved or rejected after the verification call.";
  }

  if (isApprovedPhotographer(state)) {
    return "Approved photographer profiles can only be put on hold.";
  }

  if (state.status === "on_hold") {
    return "On-hold photographer profiles can only be released back to approved or kept on hold.";
  }

  if (state.status === "rejected") {
    return "Rejected photographer profiles can only be re-approved or kept rejected.";
  }

  return "This moderation action isn't allowed for the current photographer state.";
}

function assertAllowedPhotographerReviewTransition(
  photographer: PhotographerRecord,
  nextStatus: ReviewPhotographerInput["status"],
) {
  const moderationState = getPhotographerModerationState(photographer);

  if (canReviewPhotographerWithStatus(moderationState, nextStatus)) {
    return moderationState;
  }

  throw new ForbiddenError(getInvalidReviewTransitionMessage(moderationState));
}

async function buildAdminPhotographerReviewEntry(
  photographer: PhotographerRecord,
  executor?: DBClient,
): Promise<AdminPhotographerReviewEntry> {
  const [contact, specialities, uploads] = await runAll(executor, [
    () =>
      photographerContactController.getPhotographerContactByPhotographerId(
        photographer.id,
        executor,
      ),
    () =>
      photographerSpecialityDal.getByPhotographerId(photographer.id, executor),
    () => photographerUploadDal.getByPhotographerId(photographer.id, executor),
  ]);

  return {
    id: photographer.id,
    userId: photographer.userId,
    slug: photographer.slug,
    name: photographer.name,
    avatar: photographer.avatar,
    bio: photographer.bio,
    instagramReelUrl: photographer.instagramReelUrl,
    youtubeVideoUrl: photographer.youtubeVideoUrl,
    locationCity: photographer.locationCity,
    locationCountry: photographer.locationCountry,
    experienceYears: photographer.experienceYears,
    onboardingStep: normalizeOnboardingStep(photographer.onboardingStep),
    isPublished: photographer.isPublished,
    isFeatured: photographer.isFeatured,
    status: photographer.status ?? "draft",
    rejectionReason: photographer.rejectionReason,
    reviewedAt: photographer.reviewedAt,
    createdAt: photographer.createdAt,
    updatedAt: photographer.updatedAt,
    contact: contact
      ? {
          email: contact.email,
          emailVerified: contact.emailVerified,
          phone: contact.phone,
          isPublic: contact.isPublic,
        }
      : null,
    specialities: specialities.map((speciality) => ({
      id: speciality.specialityId,
      name: speciality.name,
      startingPrice: speciality.startingPrice,
    })),
    uploads: uploads.map((upload) => ({
      displayOrder: upload.displayOrder,
      id: upload.id,
      imageUrl: upload.imageUrl,
      pinnedAt: upload.pinnedAt ? upload.pinnedAt.toISOString() : null,
    })),
    uploadsCount: uploads.length,
    portfolioPreview: uploads[0]?.imageUrl ?? null,
  };
}

async function applyPhotographerProfileUpdate(
  existing: PhotographerRecord,
  input: UpdatePhotographerProfileInput,
  executor?: DBClient,
) {
  const photographerWithSlug = await ensurePhotographerSlug(
    existing,
    executor,
    input.name,
  );
  const onboardingStep = getProgressedOnboardingStep(
    photographerWithSlug.onboardingStep,
    PROFILE_ONBOARDING_STEP,
  );
  const data = {
    ...input,
    bio: input.bio?.trim() ? input.bio : null,
    instagramReelUrl: normalizeProfileVideoUrl(
      input.instagramReelUrl,
      photographerWithSlug.instagramReelUrl,
    ),
    onboardingStep,
    youtubeVideoUrl: normalizeProfileVideoUrl(
      input.youtubeVideoUrl,
      photographerWithSlug.youtubeVideoUrl,
    ),
  };

  if (
    Object.keys(input).length === 0 &&
    photographerWithSlug.onboardingStep === onboardingStep
  ) {
    return photographerWithSlug;
  }

  if (!hasChanges(photographerWithSlug, data)) {
    return photographerWithSlug;
  }

  const photographer = await photographerDal.updateById(
    photographerWithSlug.id,
    data,
    executor,
  );

  if (!photographer) {
    throw new InternalError("Failed to update photographer");
  }

  return photographer;
}

async function sendPhotographerReviewNotification(
  notification: PhotographerReviewNotification,
) {
  try {
    await email.notifySubmissionReviewed(notification);
  } catch (error) {
    console.error("Failed to send photographer review notification", {
      error,
      status: notification.status,
      userId: notification.userId,
    });
  }
}

async function createPhotographerReviewInAppNotification(
  notification: PhotographerReviewNotification,
) {
  try {
    const title =
      notification.status === "approved"
        ? "Your profile is live"
        : notification.status === "rejected"
          ? "Your profile submission was rejected"
          : "Your profile needs changes";
    const body =
      notification.status === "approved"
        ? `${notification.submissionName} is now visible to clients.`
        : (notification.rejectionReason ?? null);

    await notificationController.create({
      body,
      link: "/studio/profile",
      title,
      type: `photographer_${notification.status}`,
      userId: notification.userId,
    });
  } catch (error) {
    console.error("Failed to create photographer review in-app notification", {
      error,
      status: notification.status,
      userId: notification.userId,
    });
  }
}

export const photographerController = {
  async getPhotographerOnboardingByUserId(userId: string) {
    const photographer = await photographerDal.getByUserId(userId);

    return buildOnboardingState(photographer);
  },

  async getPhotographerPortfolioSnapshotByUserId(
    userId: string,
  ): Promise<PhotographerPortfolioSnapshot> {
    const photographer = await getPhotographerByUserIdOrThrow(userId);
    const [contact, specialities, uploads] = await Promise.all([
      photographerContactController.getPhotographerContactByPhotographerId(
        photographer.id,
      ),
      photographerSpecialityDal.getByPhotographerId(photographer.id),
      photographerUploadDal.getByPhotographerId(photographer.id),
    ]);

    return {
      photographer,
      contact,
      onboarding: await buildOnboardingState(photographer, undefined, {
        contact,
        specialities,
        uploads,
      }),
    };
  },

  async savePhotographerAvatarStep(
    userId: string,
    input: SavePhotographerAvatarStepInput,
  ) {
    return this.savePhotographerOnboardingStep(userId, {
      step: AVATAR_ONBOARDING_STEP,
      avatar: input.avatar,
    });
  },

  async savePhotographerOnboardingStep(
    userId: string,
    input: SavePhotographerOnboardingStepInput,
  ) {
    return withTransaction(async (tx) => {
      const existing = await ensurePhotographerByUserId(userId, tx);
      assertPhotographerCanSaveOnboardingStep(existing, input.step);

      switch (input.step) {
        case ONBOARDING_STEPS[0]: {
          const photographerWithSlug = await ensurePhotographerSlug(
            existing,
            tx,
            input.name,
          );
          const photographer = await updatePhotographerRecord(
            photographerWithSlug,
            {
              name: input.name,
              bio: input.bio?.trim() ? input.bio : null,
              locationCity: input.locationCity,
              locationCountry: DEFAULT_LOCATION_COUNTRY,
              experienceYears: input.experienceYears,
              onboardingStep: getProgressedOnboardingStep(
                photographerWithSlug.onboardingStep,
                PROFILE_ONBOARDING_STEP,
              ),
            },
            tx,
          );

          return buildOnboardingState(photographer, tx);
        }

        case ONBOARDING_STEPS[1]: {
          const photographer = await updatePhotographerRecord(
            existing,
            {
              avatar: input.avatar,
              onboardingStep: getProgressedOnboardingStep(
                existing.onboardingStep,
                AVATAR_ONBOARDING_STEP,
              ),
            },
            tx,
          );

          return buildOnboardingState(photographer, tx);
        }

        case ONBOARDING_STEPS[2]: {
          await syncPhotographerSpecialities(
            existing.id,
            input.specialities,
            tx,
          );

          const photographer = await updatePhotographerRecord(
            existing,
            {
              onboardingStep: getProgressedOnboardingStep(
                existing.onboardingStep,
                SPECIALITIES_ONBOARDING_STEP,
              ),
            },
            tx,
          );

          return buildOnboardingState(photographer, tx);
        }

        case ONBOARDING_STEPS[3]: {
          const uploads = await photographerUploadDal.getByPhotographerId(
            existing.id,
            tx,
          );
          const uploadIdSet = new Set(uploads.map((upload) => upload.id));

          if (input.uploads.some((uploadId) => !uploadIdSet.has(uploadId))) {
            throw new BadRequestError(
              "Review photos must be uploaded before continuing",
            );
          }

          if (uploads.length < photographerReviewPhotoMinimum) {
            throw new BadRequestError(
              `Upload at least ${photographerReviewPhotoMinimum} review photo before continuing`,
            );
          }

          const photographer = await updatePhotographerRecord(
            existing,
            {
              onboardingStep: getProgressedOnboardingStep(
                existing.onboardingStep,
                REVIEW_PHOTOS_ONBOARDING_STEP,
              ),
            },
            tx,
          );

          return buildOnboardingState(photographer, tx, {
            uploads,
          });
        }

        case ONBOARDING_STEPS[4]: {
          const contact =
            await photographerContactController.savePhotographerContactByPhotographerId(
              existing.id,
              input.contact,
              tx,
            );

          if (isApprovedPhotographer(existing)) {
            const photographer = await updatePhotographerRecord(
              existing,
              {
                onboardingStep: FINAL_ONBOARDING_STEP,
              },
              tx,
            );

            return buildOnboardingState(photographer, tx, {
              contact,
            });
          }

          const [specialities, uploads] = await runAll(tx, [
            () =>
              photographerSpecialityDal.getByPhotographerId(existing.id, tx),
            () => photographerUploadDal.getByPhotographerId(existing.id, tx),
          ]);

          await assertReadyForPublication(
            existing,
            {
              contact,
              specialities,
              uploads,
            },
            tx,
          );

          const photographer = await updatePhotographerRecord(
            existing,
            {
              onboardingStep: FINAL_ONBOARDING_STEP,
              isPublished: false,
              rejectionReason: null,
              reviewedAt: null,
              reviewedBy: null,
              status: "submitted",
            },
            tx,
          );

          return buildOnboardingState(photographer, tx, {
            contact,
            specialities,
            uploads,
          });
        }

        default:
          throw new BadRequestError("Invalid onboarding step");
      }
    });
  },

  async getPhotographerByUserId(userId: string) {
    return getPhotographerByUserIdOrThrow(userId);
  },

  async getPublicPhotographerById(
    id: string,
    options?: {
      includeContactDetails?: boolean;
    },
  ) {
    const photographer = await photographerDal.getById(id);

    if (!photographer || !photographer.isPublished) {
      throw new NotFoundError("Photographer not found");
    }

    return buildPublicPhotographer(photographer, options);
  },

  async getPublicPhotographerBySlug(
    slug: string,
    options?: {
      includeContactDetails?: boolean;
      allowUnpublishedPreview?: boolean;
    },
  ) {
    const photographer = await photographerDal.getBySlug(slug);

    if (
      !photographer ||
      (!photographer.isPublished && !options?.allowUnpublishedPreview)
    ) {
      throw new NotFoundError("Photographer not found");
    }

    return buildPublicPhotographer(photographer, options);
  },

  async getPublicPhotographers() {
    const photographers = await photographerDal.getPublished();

    return photographers.flatMap((photographer) => {
      const listing = toPublicPhotographerListEntry(photographer);
      return listing ? [listing] : [];
    });
  },

  async getPublicPhotographerExplorePage(
    filters: PublicPhotographerExploreFilters,
    options?: {
      page?: number;
      pageSize?: number;
    },
  ): Promise<PublicPhotographerExplorePage> {
    const pageSize = Math.max(
      1,
      Math.trunc(options?.pageSize ?? PUBLIC_PHOTOGRAPHER_EXPLORE_PAGE_SIZE),
    );
    const requestedPage = Math.max(1, Math.trunc(options?.page ?? 1));
    let filteredPhotographerIds: string[] | undefined;

    if (filters.specialities.length > 0) {
      const specialityRecords = await specialityDal.getBySlugs(
        filters.specialities,
      );

      if (specialityRecords.length === 0) {
        return {
          photographers: [],
          hasMore: false,
          page: 1,
          pageSize,
          totalCount: 0,
        };
      }

      filteredPhotographerIds =
        await photographerSpecialityDal.getPhotographerIdsBySpecialityIds(
          specialityRecords.map((speciality) => speciality.id),
        );

      if (filteredPhotographerIds.length === 0) {
        return {
          photographers: [],
          hasMore: false,
          page: 1,
          pageSize,
          totalCount: 0,
        };
      }
    }

    const empty = {
      photographers: [],
      hasMore: false,
      page: 1,
      pageSize,
      totalCount: 0,
    };
    if (filters.budget) {
      const specialityIds = filters.specialities.length
        ? (await specialityDal.getBySlugs(filters.specialities)).map(
            (speciality) => speciality.id,
          )
        : undefined;
      const withinBudget = new Set(
        await getPhotographerIdsWithinBudget(
          Number(filters.budget),
          specialityIds,
        ),
      );
      filteredPhotographerIds = (
        filteredPhotographerIds ?? [...withinBudget]
      ).filter((id) => withinBudget.has(id));
      if (filteredPhotographerIds.length === 0) return empty;
    }
    // Opted-in photographers who are booked that day drop out.
    const excludePhotographerIds = filters.date
      ? await getBusyPhotographerIds(filters.date)
      : undefined;

    // Name search is forgiving (spaces, punctuation, typos), so it's ranked
    // in memory and handed to the query as a list of ids.
    let orderByIds: string[] | undefined;
    if (filters.query?.trim()) {
      const allowed = filteredPhotographerIds
        ? new Set(filteredPhotographerIds)
        : null;
      const ranked = (
        await rankPhotographersByName(filters.query, {
          location: filters.location,
        })
      )
        .map((entry) => entry.id)
        .filter((id) => !allowed || allowed.has(id));

      if (ranked.length === 0) {
        return {
          photographers: [],
          hasMore: false,
          page: 1,
          pageSize,
          totalCount: 0,
        };
      }
      filteredPhotographerIds = ranked;
      // Best match first unless the visitor picked another order.
      if (filters.sort === "recommended") orderByIds = ranked;
    }

    const totalCount = await photographerDal.countPublishedExploreList({
      experience: filters.experience,
      location: filters.location,
      photographerIds: filteredPhotographerIds,
      excludePhotographerIds,
      sort: filters.sort,
    });
    const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
    const page = Math.min(requestedPage, totalPages);
    const photographers = await photographerDal.getPublishedExplorePage({
      experience: filters.experience,
      limit: pageSize,
      location: filters.location,
      offset: (page - 1) * pageSize,
      photographerIds: filteredPhotographerIds,
      excludePhotographerIds,
      sort: filters.sort,
      orderByIds,
    });
    const photographerIds = photographers.map(
      (photographer) => photographer.id,
    );
    const [specialities, uploads] = await Promise.all([
      photographerSpecialityDal.getByPhotographerIds(photographerIds),
      photographerUploadDal.getPreviewByPhotographerIds(photographerIds, 3),
    ]);
    const specialitiesByPhotographerId =
      groupRecordsByPhotographerId(specialities);
    const uploadsByPhotographerId = groupRecordsByPhotographerId(uploads);

    return {
      photographers: photographers.flatMap((photographer) => {
        const entry = toPublicPhotographerExploreEntry(
          photographer,
          (specialitiesByPhotographerId.get(photographer.id) ?? []).map(
            (speciality) => ({
              name: speciality.name,
            }),
          ),
          (uploadsByPhotographerId.get(photographer.id) ?? []).map(
            (upload) => ({
              id: upload.id,
              imageUrl: upload.imageUrl,
            }),
          ),
        );

        return entry ? [entry] : [];
      }),
      hasMore: page < totalPages,
      page,
      pageSize,
      totalCount,
    };
  },

  async getPublicFeaturedPhotographers() {
    const photographers = await photographerDal.getFeaturedPublished();
    const photographerIds = photographers.map(
      (photographer) => photographer.id,
    );
    const [specialities, uploads] = await Promise.all([
      photographerSpecialityDal.getByPhotographerIds(photographerIds),
      photographerUploadDal.getPreviewByPhotographerIds(photographerIds, 3),
    ]);
    const specialitiesByPhotographerId =
      groupRecordsByPhotographerId(specialities);
    const uploadsByPhotographerId = groupRecordsByPhotographerId(uploads);

    return photographers.flatMap((photographer) => {
      const entry = toPublicPhotographerExploreEntry(
        photographer,
        (specialitiesByPhotographerId.get(photographer.id) ?? []).map(
          (speciality) => ({
            name: speciality.name,
          }),
        ),
        (uploadsByPhotographerId.get(photographer.id) ?? []).map((upload) => ({
          id: upload.id,
          imageUrl: upload.imageUrl,
        })),
      );

      return entry ? [entry] : [];
    });
  },

  async setPhotographerFeatured(
    id: string,
    isFeatured: boolean,
    actor: StaffActor,
  ) {
    const updated = await withTransaction(async (tx) => {
      const photographer = await photographerDal.getById(id, tx);

      if (!photographer) {
        throw new NotFoundError("Photographer not found");
      }

      const result = await photographerDal.updateById(id, { isFeatured }, tx);

      if (!result) {
        throw new InternalError("Failed to update photographer");
      }

      await staffActivityDal.logAction(
        actor,
        isFeatured ? "photographer_featured" : "photographer_unfeatured",
        result,
        tx,
      );

      return result;
    });

    return buildAdminPhotographerReviewEntry(updated);
  },

  async getPublicPhotographersByIds(ids: string[]) {
    const photographers = await photographerDal.getPublishedByIds(ids);

    return photographers.flatMap((photographer) => {
      const listing = toPublicPhotographerListEntry(photographer);
      return listing ? [listing] : [];
    });
  },

  async getAdminPhotographerEntriesPage({
    page = 1,
    query,
    sort = DEFAULT_ADMIN_PHOTOGRAPHER_LIST_SORT,
    status = DEFAULT_ADMIN_PHOTOGRAPHER_LIST_STATUS,
    city,
    onboardingStep,
    createdFrom,
    createdTo,
    stale,
    photographerIds,
  }: {
    page?: number;
    query?: string;
    sort?: AdminPhotographerListSort;
    status?: AdminPhotographerListStatusFilter;
    city?: AdminPhotographerListCityFilter;
    onboardingStep?: AdminPhotographerListOnboardingStepFilter;
    createdFrom?: Date;
    createdTo?: Date;
    stale?: boolean;
    photographerIds?: string[];
  } = {}): Promise<AdminPhotographerEntriesPage> {
    const normalizedPage = Math.max(1, Math.trunc(page));
    const totalCount = await photographerDal.countAdminList({
      query,
      status,
      city,
      onboardingStep,
      createdFrom,
      createdTo,
      stale,
      photographerIds,
    });
    const totalPages = Math.max(
      1,
      Math.ceil(totalCount / ADMIN_PHOTOGRAPHER_LIST_PAGE_SIZE),
    );
    const currentPage = Math.min(normalizedPage, totalPages);
    const rows = await photographerDal.getAdminListPage({
      limit: ADMIN_PHOTOGRAPHER_LIST_PAGE_SIZE,
      offset: (currentPage - 1) * ADMIN_PHOTOGRAPHER_LIST_PAGE_SIZE,
      query,
      sort,
      status,
      city,
      onboardingStep,
      createdFrom,
      createdTo,
      stale,
      photographerIds,
    });
    const pageIds = rows.map((row) => row.id);
    const [specialities, uploads] = await Promise.all([
      photographerSpecialityDal.getByPhotographerIds(pageIds),
      photographerUploadDal.getByPhotographerIds(pageIds),
    ]);
    const specialitiesByPhotographerId =
      groupRecordsByPhotographerId(specialities);
    const uploadsByPhotographerId = groupRecordsByPhotographerId(uploads);

    return {
      entries: rows.map((row) =>
        buildAdminPhotographerListEntry(
          row,
          specialitiesByPhotographerId.get(row.id)?.length ?? 0,
          (uploadsByPhotographerId.get(row.id) ?? []).map((upload) => ({
            displayOrder: upload.displayOrder,
            id: upload.id,
            imageUrl: upload.imageUrl,
          })),
        ),
      ),
      page: currentPage,
      pageSize: ADMIN_PHOTOGRAPHER_LIST_PAGE_SIZE,
      totalCount,
      totalPages,
    };
  },

  async getAdminPhotographerEntryById(
    id: string,
  ): Promise<AdminPhotographerReviewEntry> {
    const photographer = await photographerDal.getById(id);

    if (!photographer) {
      throw new NotFoundError("Photographer not found");
    }

    return buildAdminPhotographerReviewEntry(photographer);
  },

  async reviewPhotographer(
    id: string,
    reviewer: StaffActor,
    input: ReviewPhotographerInput,
  ): Promise<AdminPhotographerReviewEntry> {
    const reviewerId = reviewer.id;
    const { entry, notification } = await withTransaction(async (tx) => {
      const photographer = await photographerDal.getById(id, tx);

      if (!photographer) {
        throw new NotFoundError("Photographer not found");
      }

      assertAllowedPhotographerReviewTransition(photographer, input.status);

      if (input.status === "approved") {
        await assertReadyForPublication(photographer, {}, tx);
        await ensurePhotographerSlug(photographer, tx);
      }

      const reviewedPhotographer = await photographerDal.updateById(
        id,
        input.status === "approved"
          ? {
              isPublished: true,
              rejectionReason: null,
              reviewedAt: new Date(),
              reviewedBy: reviewerId,
              status: "approved",
            }
          : {
              isPublished: false,
              rejectionReason: input.rejectionReason,
              reviewedAt: new Date(),
              reviewedBy: reviewerId,
              status: input.status,
            },
        tx,
      );

      if (!reviewedPhotographer) {
        throw new InternalError("Failed to review photographer");
      }

      // `reviewedBy` only holds the latest reviewer; the log keeps them all.
      await staffActivityDal.logAction(
        reviewer,
        REVIEW_DECISION_ACTIONS[input.status],
        reviewedPhotographer,
        tx,
      );

      return {
        entry: await buildAdminPhotographerReviewEntry(
          reviewedPhotographer,
          tx,
        ),
        notification: {
          rejectionReason: input.rejectionReason ?? undefined,
          reviewUrl: `${env.NEXT_PUBLIC_BASE_URL}/studio/profile`,
          status: input.status,
          submissionName:
            reviewedPhotographer.name?.trim() || "photographer profile",
          submissionType: "profile",
          userId: reviewedPhotographer.userId,
        } satisfies PhotographerReviewNotification,
      };
    });

    await sendPhotographerReviewNotification(notification);
    await createPhotographerReviewInAppNotification(notification);

    return entry;
  },

  async updatePhotographerProfile(
    userId: string,
    input: UpdatePhotographerProfileInput,
  ) {
    const existing = await getPhotographerByUserIdOrThrow(userId);
    assertApprovedPhotographerEditPermission(existing, "profile");

    return applyPhotographerProfileUpdate(existing, input);
  },

  async assertPhotographerPhoneAvailable(phone: string) {
    const existingContact = await photographerContactDal.getByPhone(phone);

    if (existingContact) {
      throw new ConflictError(
        "A photographer with this phone number already exists",
      );
    }
  },

  async createAdminPhotographerProfile(
    userId: string,
    email: string,
    input: CreateAdminPhotographerInput,
    actor: StaffActor,
  ): Promise<AdminPhotographerReviewEntry> {
    const photographer = await withTransaction(async (tx) => {
      const created = await photographerDal.create(
        {
          userId,
          name: input.name,
          bio: input.bio ?? null,
          locationCity: input.locationCity ?? null,
          locationCountry: DEFAULT_LOCATION_COUNTRY,
          experienceYears: input.experienceYears ?? null,
          instagramReelUrl: input.instagramReelUrl ?? null,
          status: "pending_verification",
          isPublished: false,
        },
        tx,
      );

      if (!created) {
        throw new InternalError("Failed to create photographer");
      }

      const withSlug = await ensurePhotographerSlug(created, tx, input.name);

      await photographerContactController.savePhotographerContactByPhotographerId(
        withSlug.id,
        {
          phone: input.phone,
          email,
          isPublic: input.isPublic,
        },
        tx,
      );

      await staffActivityDal.logAction(
        actor,
        "photographer_created",
        withSlug,
        tx,
      );

      return withSlug;
    });

    return buildAdminPhotographerReviewEntry(photographer);
  },

  async updateAdminPhotographerProfile(
    photographerId: string,
    input: UpdatePhotographerProfileInput,
  ): Promise<AdminPhotographerReviewEntry> {
    const existing = await photographerDal.getById(photographerId);

    if (!existing) {
      throw new NotFoundError("Photographer not found");
    }

    const photographer = await applyPhotographerProfileUpdate(existing, input);

    return buildAdminPhotographerReviewEntry(photographer);
  },

  async updateAdminPhotographerAvatar(
    photographerId: string,
    avatar: string,
  ): Promise<AdminPhotographerReviewEntry> {
    const existing = await photographerDal.getById(photographerId);

    if (!existing) {
      throw new NotFoundError("Photographer not found");
    }

    const photographer = await updatePhotographerRecord(existing, { avatar });

    return buildAdminPhotographerReviewEntry(photographer);
  },

  async syncAdminPhotographerSpecialities(
    photographerId: string,
    specialities: PhotographerOnboardingSpecialityInput[],
  ): Promise<AdminPhotographerReviewEntry> {
    const existing = await photographerDal.getById(photographerId);

    if (!existing) {
      throw new NotFoundError("Photographer not found");
    }

    await syncPhotographerSpecialities(photographerId, specialities);

    return buildAdminPhotographerReviewEntry(existing);
  },

  async deletePhotographer(userId: string) {
    const existing = await getPhotographerByUserIdOrThrow(userId);
    // Replaces the ON DELETE CASCADE foreign keys on contact, specialities,
    // uploads and events.
    const photographer = await withTransaction(async (tx) => {
      await deletePhotographerDependents(existing.id, tx);

      return photographerDal.deleteById(existing.id, tx);
    });

    if (!photographer) {
      throw new InternalError("Failed to delete photographer");
    }

    return photographer;
  },
};
