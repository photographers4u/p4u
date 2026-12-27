import "server-only";

import type { TrafficFilters } from "@/lib/traffic-filters";
import { collections } from "@/server/db";
import type { PhotographerDoc } from "@/server/db/schema";
import { loadTrafficScope } from "@/server/services/admin-site-analytics";
import { PHOTOGRAPHER_STALE_THRESHOLD_DAYS } from "@/zod/schema/photographer";

const DAY = 24 * 60 * 60 * 1000;
const JOIN_PATHS = ["/become-a-photographer", "/join-us"];

/** In order. Someone at stage N has finished every stage up to N. */
const STAGES = [
  "Created a photographer account",
  "Saved profile details",
  "Added a profile photo",
  "Chose specialities and prices",
  "Uploaded sample photos",
  "Submitted for review",
  "Approved",
] as const;
const SUBMITTED = 5;
const APPROVED = 6;

type Listing = Pick<
  PhotographerDoc,
  "_id" | "userId" | "name" | "onboardingStep" | "status" | "createdAt"
> & { updatedAt: Date };

function stageOf(listing: Listing | undefined) {
  if (!listing) return 0;
  if (listing.status === "approved") return APPROVED;
  if ((listing.status ?? "draft") !== "draft") return SUBMITTED;
  // A draft has at most saved its sample photos (step 4).
  return Math.min(listing.onboardingStep, SUBMITTED - 1);
}

/**
 * Photographers who signed themselves up in the period, and how far each
 * got. Profiles added by staff or imported are left out: they are created
 * already past "draft" and stay on step 1, which a self sign-up can't do
 * (submitting is the only way out of draft, and it sets the last step).
 */
export async function getOnboardingFunnel(filters: TrafficFilters) {
  const { scope } = await loadTrafficScope(filters);
  const range = { $gte: scope.window.since, $lt: scope.window.until };

  const [listings, studios, joinVisitors] = await Promise.all([
    collections.photographer
      .find(
        {
          createdAt: range,
          $or: [{ status: { $in: ["draft", null] } }, { onboardingStep: 5 }],
        },
        {
          projection: {
            userId: 1,
            name: 1,
            onboardingStep: 1,
            status: 1,
            createdAt: 1,
            updatedAt: 1,
          },
        },
      )
      .toArray() as Promise<Listing[]>,
    // Everyone who joins gets a Studio straight away, before any step is saved.
    collections.studio
      .find(
        { createdAt: range },
        { projection: { ownerId: 1, name: 1, createdAt: 1 } },
      )
      .toArray(),
    collections.sitePageview.distinct("visitorId", {
      createdAt: range,
      path: { $in: JOIN_PATHS },
      visitorId: { $type: "string", $nin: scope.excludedVisitorIds },
    }),
  ]);

  const [staffCreated, ownersWithListing, photographerOwners] =
    await Promise.all([
      collections.staffActivity.distinct("photographerId", {
        action: "photographer_created",
      }),
      collections.photographer.distinct("userId", {
        userId: { $in: studios.map((studio) => studio.ownerId) },
      }),
      collections.user.distinct("_id", {
        _id: { $in: studios.map((studio) => studio.ownerId) },
        role: "photographer",
      }),
    ]);
  const byStaff = new Set(staffCreated);
  const hasListing = new Set(ownersWithListing);
  const isPhotographer = new Set<string>(photographerOwners);

  const people = [
    ...listings
      .filter((listing) => !byStaff.has(listing._id))
      .map((listing) => ({
        id: listing._id,
        photographerId: listing._id as string | null,
        name: listing.name,
        stage: stageOf(listing),
        startedAt: listing.createdAt,
        lastActivityAt: listing.updatedAt,
      })),
    ...studios
      .filter(
        (studio) =>
          !hasListing.has(studio.ownerId) && isPhotographer.has(studio.ownerId),
      )
      .map((studio) => ({
        id: studio._id,
        photographerId: null,
        name: studio.name as string | null,
        stage: 0,
        startedAt: studio.createdAt,
        lastActivityAt: studio.createdAt,
      })),
  ];

  const staleBefore = Date.now() - PHOTOGRAPHER_STALE_THRESHOLD_DAYS * DAY;
  const unfinished = people
    .filter((person) => person.stage < SUBMITTED)
    .sort((a, b) => b.lastActivityAt.getTime() - a.lastActivityAt.getTime())
    .map((person) => ({
      id: person.id,
      photographerId: person.photographerId,
      name: person.name,
      stoppedBefore: STAGES[person.stage + 1],
      startedAt: person.startedAt.toISOString(),
      idleDays: Math.floor(
        (Date.now() - person.lastActivityAt.getTime()) / DAY,
      ),
      abandoned: person.lastActivityAt.getTime() < staleBefore,
    }));

  return {
    joinVisitors: joinVisitors.length,
    started: people.length,
    submitted: people.filter((person) => person.stage >= SUBMITTED).length,
    approved: people.filter((person) => person.stage === APPROVED).length,
    inProgress: unfinished.filter((person) => !person.abandoned).length,
    abandoned: unfinished.filter((person) => person.abandoned).length,
    steps: STAGES.map((label, index) => ({
      label,
      value: people.filter((person) => person.stage >= index).length,
    })),
    unfinished,
    abandonedAfterDays: PHOTOGRAPHER_STALE_THRESHOLD_DAYS,
  };
}
