import "server-only";

import { isApprovedPhotographer } from "@/lib/photographer-status";
import {
  DEFAULT_INVOICE_SETTINGS,
  deliverableTypeLabels,
  eventServiceLabels,
} from "@/lib/studio";
import {
  API_CACHE_NAMESPACES,
  invalidateApiCacheNamespaces,
} from "@/server/api/lib/response-cache";
import { collections } from "@/server/db";
import { BadRequestError } from "@/server/db/helpers/errors";
import { savePhotographerOnboardingStepByUserId } from "@/server/services/photographer";
import { requireStudio } from "@/server/services/studio";
import { ONBOARDING_STEPS } from "@/zod/helpers/enum";
import type {
  ContractTemplateInput,
  CustomService,
  InvoiceSettings,
  NotifySettingsInput,
  PaymentDetailsInput,
  PaymentSettingsInput,
  StudioPackage,
  StudioServicesInput,
} from "@/zod/schema/studio";

/**
 * Services in one place (Settings -> Services).
 *
 * Two layers, one source of truth each:
 * - Platform categories + starting prices live in `app_photographer_speciality`.
 *   They power the Photographers4U search filters and price sorting, so they
 *   are only written through the photographer's own (approved) profile.
 * - Custom services live on the studio. Each one is listed under exactly one
 *   platform category; showing it on the profile guarantees that category is
 *   offered too, so the photographer is still found by that filter.
 */

export type CategoryEditState =
  /** Approved listing: categories are editable here. */
  | "editable"
  /** No P4U listing yet: only custom services (kept private). */
  | "no-listing"
  /** Listing in onboarding or under review: categories are read-only. */
  | "locked";

async function getOwnPhotographer(userId: string) {
  return collections.photographer.findOne(
    { userId },
    { projection: { status: 1, isPublished: 1, slug: 1 } },
  );
}

export async function getStudioServices(userId: string) {
  const studio = await requireStudio(userId, "settings.manage");
  const [photographer, specialities] = await Promise.all([
    getOwnPhotographer(userId),
    collections.speciality
      .find({}, { projection: { name: 1, slug: 1 } })
      .sort({ name: 1 })
      .toArray(),
  ]);

  const selected = photographer
    ? await collections.photographerSpeciality
        .find(
          { photographerId: photographer._id },
          { projection: { specialityId: 1, startingPrice: 1 } },
        )
        .toArray()
    : [];

  const state: CategoryEditState = !photographer
    ? "no-listing"
    : isApprovedPhotographer({ status: photographer.status ?? null })
      ? "editable"
      : "locked";

  return {
    state,
    publicSlug:
      photographer?.isPublished && photographer.slug ? photographer.slug : null,
    specialities: specialities.map((s) => ({ id: s._id, name: s.name })),
    categories: selected.map((row) => ({
      specialityId: row.specialityId,
      startingPrice: row.startingPrice,
    })),
    customServices: studio.customServices ?? [],
  };
}

/**
 * Categories the profile must offer: everything chosen, plus any category a
 * visible custom service sits under (priced at its cheapest service).
 */
export function resolveCategories(input: StudioServicesInput) {
  const prices = new Map(
    input.categories.map((c) => [c.specialityId, c.startingPrice]),
  );
  const added: string[] = [];

  for (const service of input.customServices) {
    if (!service.showOnProfile || prices.has(service.specialityId)) continue;
    const cheapest = Math.min(
      ...input.customServices
        .filter(
          (s) =>
            s.showOnProfile &&
            s.specialityId === service.specialityId &&
            s.startingPrice !== null,
        )
        .map((s) => s.startingPrice as number),
    );
    prices.set(service.specialityId, Number.isFinite(cheapest) ? cheapest : 0);
    added.push(service.specialityId);
  }

  return {
    categories: [...prices].map(([specialityId, startingPrice]) => ({
      specialityId,
      startingPrice,
    })),
    added,
  };
}

export async function saveStudioServices(
  userId: string,
  input: StudioServicesInput,
) {
  const studio = await requireStudio(userId, "settings.manage");

  const ids = new Set(input.customServices.map((s) => s.id));
  if (ids.size !== input.customServices.length) {
    throw new BadRequestError("Each custom service needs its own id.");
  }
  const names = new Set(
    input.customServices.map((s) => s.name.trim().toLowerCase()),
  );
  if (names.size !== input.customServices.length) {
    throw new BadRequestError("Two custom services have the same name.");
  }
  const missingPrice = input.customServices.find(
    (s) => s.showOnProfile && s.startingPrice === null,
  );
  if (missingPrice) {
    throw new BadRequestError(
      `Add a starting price for “${missingPrice.name}” to show it on your profile.`,
    );
  }

  const referenced = [
    ...new Set([
      ...input.categories.map((c) => c.specialityId),
      ...input.customServices.map((s) => s.specialityId),
    ]),
  ];
  const known = await collections.speciality.countDocuments({
    _id: { $in: referenced },
  });
  if (known !== referenced.length) {
    throw new BadRequestError("Some of those categories no longer exist.");
  }

  const photographer = await getOwnPhotographer(userId);
  const canEditCategories =
    photographer &&
    isApprovedPhotographer({ status: photographer.status ?? null });

  let addedCategoryIds: string[] = [];

  if (canEditCategories) {
    const { categories, added } = resolveCategories(input);
    if (categories.length === 0) {
      throw new BadRequestError(
        "Keep at least one category so clients can find you in search.",
      );
    }
    addedCategoryIds = added;
    await savePhotographerOnboardingStepByUserId(userId, {
      step: ONBOARDING_STEPS[2],
      specialities: categories,
    });
    if (photographer.isPublished) {
      await invalidateApiCacheNamespaces(
        [
          API_CACHE_NAMESPACES.publicPhotographerDirectory,
          API_CACHE_NAMESPACES.publicPhotographerDetails,
        ],
        { bypassSeconds: 300 },
      );
    }
  }

  const customServices: CustomService[] = input.customServices.map((s) => ({
    ...s,
    name: s.name.trim(),
    // Without an approved listing there's no profile to show them on.
    showOnProfile: canEditCategories ? s.showOnProfile : false,
  }));

  await collections.studio.updateOne(
    { _id: studio.id },
    { $set: { customServices, updatedAt: new Date() } },
  );

  return { addedCategoryIds };
}

export async function saveStudioPackages(
  userId: string,
  packages: StudioPackage[],
) {
  const studio = await requireStudio(userId, "settings.manage");
  if (new Set(packages.map((p) => p.id)).size !== packages.length) {
    throw new BadRequestError("Each package needs its own id.");
  }
  const names = new Set(packages.map((p) => p.name.trim().toLowerCase()));
  if (names.size !== packages.length) {
    throw new BadRequestError("Two packages have the same name.");
  }
  const empty = packages.find((p) => p.deliverables.length === 0);
  if (empty) {
    throw new BadRequestError(
      `Add at least one deliverable to “${empty.name}”.`,
    );
  }

  await collections.studio.updateOne(
    { _id: studio.id },
    {
      $set: {
        packages: packages.map((p) => ({
          ...p,
          name: p.name.trim(),
          services: [...new Set(p.services)],
          price: p.price ?? null,
          description: p.description?.trim() || null,
          isPublic: p.isPublic === true,
        })),
        updatedAt: new Date(),
      },
    },
  );
}

export async function savePaymentSettings(
  userId: string,
  input: PaymentSettingsInput,
) {
  const studio = await requireStudio(userId, "settings.manage");
  if (new Set(input.splits.map((s) => s.id)).size !== input.splits.length) {
    throw new BadRequestError("Each split needs its own id.");
  }
  await collections.studio.updateOne(
    { _id: studio.id },
    {
      $set: {
        paymentSettings: {
          splits: input.splits.map((s) => ({
            ...s,
            label: s.label.trim(),
            days: s.due === "custom" ? 0 : s.days,
          })),
          modes: input.modes,
        },
        updatedAt: new Date(),
      },
    },
  );
}

export async function saveInvoiceSettings(
  userId: string,
  input: InvoiceSettings,
) {
  const studio = await requireStudio(userId, "settings.manage");
  await collections.studio.updateOne(
    { _id: studio.id },
    { $set: { invoiceSettings: input, updatedAt: new Date() } },
  );
}

/**
 * Saves only how clients pay (UPI, QR, bank). Studios that never saved
 * invoice settings get the defaults merged in, so invoiceSettings is always
 * complete.
 */
export async function savePaymentDetails(
  userId: string,
  input: PaymentDetailsInput,
) {
  const studio = await requireStudio(userId, "settings.manage");
  await collections.studio.updateOne({ _id: studio.id }, [
    {
      $set: {
        invoiceSettings: {
          $mergeObjects: [
            { $literal: DEFAULT_INVOICE_SETTINGS },
            { $ifNull: ["$invoiceSettings", {}] },
            { $literal: input },
          ],
        },
        updatedAt: "$$NOW",
      },
    },
  ]);
}

/** Custom services shown on a photographer's public profile. */
export async function getPublicCustomServices(photographerId: string) {
  const photographer = await collections.photographer.findOne(
    { _id: photographerId },
    { projection: { userId: 1 } },
  );
  if (!photographer) return [];
  const studio = await collections.studio.findOne(
    { ownerId: photographer.userId },
    { projection: { customServices: 1 } },
  );
  return (studio?.customServices ?? []).filter(
    (s) => s.showOnProfile && s.startingPrice !== null,
  );
}

/** Saves (or, with null, resets) the studio's contract template. */
export async function saveContractTemplate(
  userId: string,
  input: ContractTemplateInput,
) {
  const studio = await requireStudio(userId, "settings.manage");
  await collections.studio.updateOne(
    { _id: studio.id },
    { $set: { contractTemplate: input.sections, updatedAt: new Date() } },
  );
}

/** Settings -> Workspace: which channels client-activity alerts use. */
export async function saveNotifySettings(
  userId: string,
  input: NotifySettingsInput,
) {
  const studio = await requireStudio(userId, "settings.manage");
  await collections.studio.updateOne(
    { _id: studio.id },
    { $set: { notifyOn: input, updatedAt: new Date() } },
  );
}

/** Packages a studio chose to show on its public profile. */
export async function getPublicPackages(photographerId: string) {
  const photographer = await collections.photographer.findOne(
    { _id: photographerId },
    { projection: { userId: 1 } },
  );
  if (!photographer) return [];
  const studio = await collections.studio.findOne(
    { ownerId: photographer.userId },
    { projection: { packages: 1 } },
  );
  return (studio?.packages ?? [])
    .filter((pkg) => pkg.isPublic)
    .map((pkg) => ({
      id: pkg.id,
      name: pkg.name,
      price: pkg.price ?? null,
      description: pkg.description ?? null,
      includes: [
        ...pkg.deliverables.map(
          (item) =>
            `${item.quantity ? `${item.quantity} ` : ""}${deliverableTypeLabels[item.type]}${item.edit === "unedited" ? " (unedited)" : ""}`,
        ),
        ...pkg.services.map((service) => eventServiceLabels[service]),
      ],
    }));
}

export type PublicPackage = Awaited<
  ReturnType<typeof getPublicPackages>
>[number];
