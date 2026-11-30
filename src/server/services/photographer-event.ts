import "server-only";

import type { DashboardOverviewRange } from "@/lib/dashboard-overview-range";
import { bookmarkDal } from "@/server/db/dal/bookmark";
import {
  type PhotographerEventType,
  photographerEventDal,
} from "@/server/db/dal/photographer-event";
import { photographerUploadDal } from "@/server/db/dal/photographer-upload";
import type { DashboardTimeBucket } from "@/server/db/helpers/date-bucket";
import type { PhotographerContactEventMethod } from "@/zod/schema/photographer-event";

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function resolveRangeWindow(range: DashboardOverviewRange): {
  since: Date;
  bucket: DashboardTimeBucket;
} {
  const now = Date.now();

  switch (range) {
    case "3m":
      return { since: new Date(now - 90 * MS_PER_DAY), bucket: "day" };
    case "6m":
      return { since: new Date(now - 182 * MS_PER_DAY), bucket: "week" };
    case "1y":
      return { since: new Date(now - 365 * MS_PER_DAY), bucket: "week" };
    default:
      return { since: new Date(now - 30 * MS_PER_DAY), bucket: "day" };
  }
}

export async function recordProfileView({
  photographerId,
  viewerUserId,
}: {
  photographerId: string;
  viewerUserId: string | null;
}) {
  try {
    await photographerEventDal.recordEvent({
      photographerId,
      viewerUserId,
      eventType: "view",
    });
  } catch (error) {
    // Analytics are non-critical; never let a tracking failure break the
    // profile page.
    console.error("Failed to record photographer profile view", {
      error,
      photographerId,
    });
  }
}

export async function recordContactClick({
  photographerId,
  viewerUserId,
  method,
}: {
  photographerId: string;
  viewerUserId: string;
  method: PhotographerContactEventMethod;
}) {
  await photographerEventDal.recordEvent({
    photographerId,
    viewerUserId,
    eventType: photographerEventDal.contactMethodToEventType(method),
  });
}

const GATED_ATTEMPT_LIMIT = 20;
const GATED_ATTEMPT_WINDOW_MS = 10 * 60 * 1000;
const gatedAttemptsByClient = new Map<string, number[]>();

/**
 * Small per-instance throttle for the public sign-in-wall endpoint, so one
 * client (or a bot) can't flood the analytics. Good enough for analytics; it
 * is not a security boundary.
 */
function allowGatedAttempt(clientKey: string, now = Date.now()) {
  const recent = (gatedAttemptsByClient.get(clientKey) ?? []).filter(
    (time) => now - time < GATED_ATTEMPT_WINDOW_MS,
  );
  if (recent.length >= GATED_ATTEMPT_LIMIT) {
    gatedAttemptsByClient.set(clientKey, recent);
    return false;
  }
  recent.push(now);
  gatedAttemptsByClient.set(clientKey, recent);

  // Keep the map from growing without bound on a long-lived server.
  if (gatedAttemptsByClient.size > 10_000) {
    for (const [key, times] of gatedAttemptsByClient) {
      if (times.every((time) => now - time >= GATED_ATTEMPT_WINDOW_MS)) {
        gatedAttemptsByClient.delete(key);
      }
    }
  }
  return true;
}

/**
 * A signed-out visitor clicked a contact button and was sent to sign in.
 * Stored apart from real contacts so photographer stats and studio leads only
 * ever count people who actually got the number.
 */
export async function recordGatedContactAttempt({
  photographerId,
  method,
  clientKey,
}: {
  photographerId: string;
  method: PhotographerContactEventMethod;
  clientKey: string;
}) {
  if (!allowGatedAttempt(clientKey)) {
    return;
  }

  try {
    if (!(await photographerEventDal.isPublishedPhotographer(photographerId))) {
      return;
    }

    await photographerEventDal.recordEvent({
      photographerId,
      viewerUserId: null,
      eventType: photographerEventDal.gatedMethodToEventType(method),
    });
  } catch (error) {
    // Analytics are non-critical; the visitor is already on their way to
    // the sign-in page.
    console.error("Failed to record gated contact attempt", {
      error,
      photographerId,
    });
  }
}

export async function getContactedPhotographerIdsByUserId(userId: string) {
  return photographerEventDal.getContactedPhotographerIdsByUserId(userId);
}

export type PhotographerGrowthOverview = {
  range: DashboardOverviewRange;
  counts: { views: number; contactCalls: number; contactEmails: number };
  viewSeries: { date: string; count: number }[];
  savedByCount: number;
  portfolioImageCount: number;
  recentContactEvents: { eventType: PhotographerEventType; createdAt: Date }[];
};

export async function getPhotographerGrowthOverview(
  photographerId: string,
  range: DashboardOverviewRange,
): Promise<PhotographerGrowthOverview> {
  const { since, bucket } = resolveRangeWindow(range);

  const [
    counts,
    viewSeriesRaw,
    savedByCount,
    portfolioImageCount,
    recentContactEvents,
  ] = await Promise.all([
    photographerEventDal.getEventCounts(photographerId, since),
    photographerEventDal.getEventSeries({
      photographerId,
      eventType: "view",
      bucket,
      since,
    }),
    bookmarkDal.countByValue("photographer", photographerId),
    photographerUploadDal.getCountByPhotographerId(photographerId),
    photographerEventDal.getRecentContactEvents(photographerId, 8),
  ]);

  return {
    range,
    counts,
    viewSeries: viewSeriesRaw.map((point) => ({
      date: point.bucket.toISOString(),
      count: point.count,
    })),
    savedByCount,
    portfolioImageCount,
    recentContactEvents,
  };
}
