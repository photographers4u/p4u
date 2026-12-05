import "server-only";

import { unstable_cache } from "next/cache";
import type { PublicPhotographerExploreFilters } from "@/lib/public-photographer-explore";
import { API_CACHE_NAMESPACES } from "@/server/api/lib/response-cache";
import { getAuthSession } from "@/server/auth/session";
import { photographerController } from "@/server/db/controller/photographer";
import { photographerContactController } from "@/server/db/controller/photographer-contact";
import { photographerDal } from "@/server/db/dal/photographer";
import type { StaffActor } from "@/server/db/dal/staff-activity";
import { NotFoundError } from "@/server/db/helpers/errors";
import type {
  PhotographerContact,
  SavePhotographerContactInput,
} from "@/zod/schema";
import type {
  AdminPhotographerListCityFilter,
  AdminPhotographerListOnboardingStepFilter,
  AdminPhotographerListSort,
  AdminPhotographerListStatusFilter,
  Photographer,
  PhotographerOnboardingState,
  ReviewPhotographerInput,
  SavePhotographerAvatarStepInput,
  SavePhotographerOnboardingStepInput,
  UpdatePhotographerProfileInput,
} from "@/zod/schema/photographer";
import {
  adminPhotographerListCityFilterValues as ADMIN_PHOTOGRAPHER_LIST_CITIES,
  adminPhotographerListSortValues as ADMIN_PHOTOGRAPHER_LIST_SORTS,
  adminPhotographerListStatusFilterValues as ADMIN_PHOTOGRAPHER_LIST_STATUS_FILTERS,
  DEFAULT_ADMIN_PHOTOGRAPHER_LIST_CITY,
  DEFAULT_ADMIN_PHOTOGRAPHER_LIST_ONBOARDING_STEP,
  DEFAULT_ADMIN_PHOTOGRAPHER_LIST_SORT,
  DEFAULT_ADMIN_PHOTOGRAPHER_LIST_STATUS,
  PHOTOGRAPHER_STALE_THRESHOLD_DAYS,
  photographerSchema,
} from "@/zod/schema/photographer";
export {
  DEFAULT_ADMIN_PHOTOGRAPHER_LIST_CITY,
  DEFAULT_ADMIN_PHOTOGRAPHER_LIST_ONBOARDING_STEP,
  DEFAULT_ADMIN_PHOTOGRAPHER_LIST_SORT,
  DEFAULT_ADMIN_PHOTOGRAPHER_LIST_STATUS,
  PHOTOGRAPHER_STALE_THRESHOLD_DAYS,
};
export {
  ADMIN_PHOTOGRAPHER_LIST_CITIES,
  ADMIN_PHOTOGRAPHER_LIST_SORTS,
  ADMIN_PHOTOGRAPHER_LIST_STATUS_FILTERS,
};
export type {
  AdminPhotographerListCityFilter,
  AdminPhotographerListOnboardingStepFilter,
  AdminPhotographerListSort,
  AdminPhotographerListStatusFilter,
};

export type AdminPhotographerEntriesPage = Awaited<
  ReturnType<typeof photographerController.getAdminPhotographerEntriesPage>
>;
export type AdminPhotographerListEntry =
  AdminPhotographerEntriesPage["entries"][number];
export type AdminPhotographerReviewEntry = Awaited<
  ReturnType<typeof photographerController.getAdminPhotographerEntryById>
>;
export type PublicPhotographerDetail = Awaited<
  ReturnType<typeof photographerController.getPublicPhotographerBySlug>
>;
export type PhotographerPortfolioSnapshot = {
  contact: PhotographerContact | null;
  onboarding: PhotographerOnboardingState;
  photographer: Photographer;
};
export type PublicPhotographerExplorePage = Awaited<
  ReturnType<typeof photographerController.getPublicPhotographerExplorePage>
>;
export type PublicPhotographerExploreEntry =
  PublicPhotographerExplorePage["photographers"][number];

export type PublicPhotographerListEntry = Awaited<
  ReturnType<typeof photographerController.getPublicPhotographers>
>[number];

const PUBLIC_PHOTOGRAPHER_DIRECTORY_CACHE_TTL_SECONDS = 60;
const PUBLIC_PHOTOGRAPHER_DETAIL_CACHE_TTL_SECONDS = 60;

function toPhotographer(
  photographer: Awaited<
    ReturnType<typeof photographerController.getPhotographerByUserId>
  >,
): Photographer {
  return photographerSchema.parse({
    ...photographer,
    createdAt: photographer.createdAt.toISOString(),
    slug: photographer.slug ?? null,
    updatedAt: photographer.updatedAt.toISOString(),
    reviewedAt: photographer.reviewedAt?.toISOString() ?? null,
    status: photographer.status ?? "draft",
  });
}

export async function getPhotographerOnboardingByUserId(
  userId: string,
): Promise<PhotographerOnboardingState> {
  return photographerController.getPhotographerOnboardingByUserId(userId);
}

export async function getPhotographerProfileByUserId(
  userId: string,
): Promise<Photographer> {
  return toPhotographer(
    await photographerController.getPhotographerByUserId(userId),
  );
}

export async function getPhotographerContactByUserId(
  userId: string,
): Promise<PhotographerContact | null> {
  return photographerContactController.getPhotographerContactByUserId(userId);
}

export async function getPhotographerPortfolioByUserId(
  userId: string,
): Promise<PhotographerPortfolioSnapshot> {
  const snapshot =
    await photographerController.getPhotographerPortfolioSnapshotByUserId(
      userId,
    );

  return {
    photographer: toPhotographer(snapshot.photographer),
    onboarding: snapshot.onboarding,
    contact: snapshot.contact,
  };
}

export async function getPublicPhotographerBySlug(
  slug: string,
  options?: {
    includeContactDetails?: boolean;
  },
): Promise<PublicPhotographerDetail> {
  return getCachedPublicPhotographerBySlug(
    slug,
    options?.includeContactDetails ?? false,
  );
}

// Bypasses isPublished and the response cache so an admin can share a
// not-yet-approved profile with the photographer for confirmation.
export async function getPreviewPhotographerBySlug(
  slug: string,
): Promise<PublicPhotographerDetail> {
  return photographerController.getPublicPhotographerBySlug(slug, {
    includeContactDetails: true,
    allowUnpublishedPreview: true,
  });
}

export async function getPublicPhotographers(): Promise<
  PublicPhotographerListEntry[]
> {
  return getCachedPublicPhotographers();
}

export async function getPublicPhotographerExplorePage(
  filters: PublicPhotographerExploreFilters,
  options?: {
    page?: number;
    pageSize?: number;
  },
): Promise<PublicPhotographerExplorePage> {
  return getCachedPublicPhotographerExplorePage(
    filters,
    options?.page ?? 1,
    options?.pageSize,
  );
}

export async function getPublicPhotographersByIds(
  ids: string[],
): Promise<PublicPhotographerListEntry[]> {
  return photographerController.getPublicPhotographersByIds(ids);
}

const getCachedPublicPhotographerBySlug = unstable_cache(
  async (slug: string, includeContactDetails: boolean) =>
    photographerController.getPublicPhotographerBySlug(slug, {
      includeContactDetails,
    }),
  ["public-photographer-by-slug"],
  {
    revalidate: PUBLIC_PHOTOGRAPHER_DETAIL_CACHE_TTL_SECONDS,
    tags: [API_CACHE_NAMESPACES.publicPhotographerDetails],
  },
);

const getCachedPublicPhotographers = unstable_cache(
  async () => photographerController.getPublicPhotographers(),
  ["public-photographers-list"],
  {
    revalidate: PUBLIC_PHOTOGRAPHER_DIRECTORY_CACHE_TTL_SECONDS,
    tags: [API_CACHE_NAMESPACES.publicPhotographerDirectory],
  },
);

const getCachedPublicPhotographerExplorePage = unstable_cache(
  async (
    filters: PublicPhotographerExploreFilters,
    page: number,
    pageSize?: number,
  ) =>
    photographerController.getPublicPhotographerExplorePage(filters, {
      page,
      pageSize,
    }),
  ["public-photographers-explore"],
  {
    revalidate: PUBLIC_PHOTOGRAPHER_DIRECTORY_CACHE_TTL_SECONDS,
    tags: [API_CACHE_NAMESPACES.publicPhotographerDirectory],
  },
);

const getCachedPublicFeaturedPhotographers = unstable_cache(
  async () => photographerController.getPublicFeaturedPhotographers(),
  ["public-photographers-featured"],
  {
    revalidate: PUBLIC_PHOTOGRAPHER_DIRECTORY_CACHE_TTL_SECONDS,
    tags: [API_CACHE_NAMESPACES.publicPhotographerDirectory],
  },
);

export async function getPublicFeaturedPhotographers(): Promise<
  PublicPhotographerExploreEntry[]
> {
  return getCachedPublicFeaturedPhotographers();
}

export async function setPhotographerFeaturedById(
  id: string,
  isFeatured: boolean,
  actor: StaffActor,
) {
  return photographerController.setPhotographerFeatured(id, isFeatured, actor);
}

export async function getAdminPhotographerEntriesPage(filters?: {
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
}): Promise<AdminPhotographerEntriesPage> {
  return photographerController.getAdminPhotographerEntriesPage(filters);
}

export async function getAdminPhotographerEntryById(
  id: string,
): Promise<AdminPhotographerReviewEntry> {
  return photographerController.getAdminPhotographerEntryById(id);
}

export type AdminPhotographerQuickFilterCounts = {
  total: number;
  submitted: number;
  pendingVerification: number;
  onHold: number;
  stale: number;
};

export async function getAdminPhotographerQuickFilterCounts(): Promise<AdminPhotographerQuickFilterCounts> {
  const [statusCounts, staleCount] = await Promise.all([
    photographerDal.getStatusCounts(),
    photographerDal.countAdminList({ stale: true }),
  ]);
  const byStatus = new Map(
    statusCounts.map((entry) => [entry.status, entry.count]),
  );

  return {
    total: statusCounts.reduce((sum, entry) => sum + entry.count, 0),
    submitted: byStatus.get("submitted") ?? 0,
    pendingVerification: byStatus.get("pending_verification") ?? 0,
    onHold: byStatus.get("on_hold") ?? 0,
    stale: staleCount,
  };
}

async function getCurrentUserId(headers: Headers) {
  const session = await getAuthSession({ headers });
  return session?.user?.id ?? null;
}

export async function getCurrentPhotographer(
  headers: Headers,
): Promise<Photographer | null> {
  const userId = await getCurrentUserId(headers);

  if (!userId) {
    return null;
  }

  try {
    return await getPhotographerProfileByUserId(userId);
  } catch (error) {
    if (error instanceof NotFoundError) {
      return null;
    }

    throw error;
  }
}

export async function getCurrentPhotographerOnboarding(
  headers: Headers,
): Promise<PhotographerOnboardingState | null> {
  const userId = await getCurrentUserId(headers);

  if (!userId) {
    return null;
  }

  return getPhotographerOnboardingByUserId(userId);
}

export async function getCurrentPhotographerContact(
  headers: Headers,
): Promise<PhotographerContact | null> {
  const userId = await getCurrentUserId(headers);

  if (!userId) {
    return null;
  }

  try {
    return await getPhotographerContactByUserId(userId);
  } catch (error) {
    if (error instanceof NotFoundError) {
      return null;
    }

    throw error;
  }
}

export async function savePhotographerAvatarByUserId(
  userId: string,
  input: SavePhotographerAvatarStepInput,
) {
  return photographerController.savePhotographerAvatarStep(userId, input);
}

export async function updatePhotographerProfileByUserId(
  userId: string,
  input: UpdatePhotographerProfileInput,
) {
  return photographerController.updatePhotographerProfile(userId, input);
}

export async function savePhotographerOnboardingStepByUserId(
  userId: string,
  input: SavePhotographerOnboardingStepInput,
) {
  return photographerController.savePhotographerOnboardingStep(userId, input);
}

export async function savePhotographerContactByUserId(
  userId: string,
  input: SavePhotographerContactInput,
) {
  return photographerContactController.savePhotographerContactByUserId(
    userId,
    input,
  );
}

export async function reviewPhotographerById(
  id: string,
  reviewer: StaffActor,
  input: ReviewPhotographerInput,
) {
  return photographerController.reviewPhotographer(id, reviewer, input);
}

export async function deletePhotographerByUserId(userId: string) {
  return photographerController.deletePhotographer(userId);
}
