import "server-only";

import { siteConfig } from "@/config/site";
import { isBotUserAgent, parseDevice } from "@/server/analytics/device";
import {
  geoFromTimezone,
  resolveIpGeo,
  reverseGeocode,
} from "@/server/analytics/geo";
import { collections } from "@/server/db";
import { newId } from "@/server/db/helpers/base-column";
import { isDuplicateKeyError } from "@/server/db/helpers/mongo";
import type {
  SiteChannel,
  SitePageviewDoc,
  SiteSessionDoc,
} from "@/server/db/schema";
import type {
  SiteAnalyticsCollectInput,
  SiteAnalyticsLocationInput,
  SiteAnalyticsUtm,
} from "@/zod/schema/site-analytics";

const SEARCH_HOSTS =
  /(^|\.)(google|bing|duckduckgo|yahoo|yandex|baidu|ecosia|startpage|search\.brave|qwant)\./i;
const SOCIAL_HOSTS =
  /(^|\.)(facebook|fb|instagram|t\.co|twitter|x|linkedin|lnkd|youtube|youtu|whatsapp|wa|pinterest|reddit|threads|snapchat|telegram|quora)\.(com|me|in|net|be|org)$/i;

const ownHost = (() => {
  try {
    return new URL(siteConfig.url).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
})();

function referrerHostOf(referrer: string | null) {
  if (!referrer) return null;
  try {
    return new URL(referrer).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return null;
  }
}

export function classifyChannel(
  referrerHost: string | null,
  utm: SiteAnalyticsUtm | null,
): SiteChannel {
  if (utm?.source || utm?.medium || utm?.campaign) return "campaign";
  if (!referrerHost) return "direct";
  if (ownHost && referrerHost === ownHost) return "internal";
  if (SEARCH_HOSTS.test(referrerHost)) return "search";
  if (SOCIAL_HOSTS.test(referrerHost) || referrerHost.startsWith("l.facebook"))
    return "social";
  return "referral";
}

type RequestContext = {
  headers: Headers;
  userId: string | null;
};

const PROFILE_PATH = /^\/p\/[^/]+/;
/** Accounts created this close to (or after) the visit's start count as sign-ups in it. */
const SIGNUP_GRACE_MS = 2 * 60 * 1000;

const SESSION_PROJECTION = {
  device: 1,
  geo: 1,
  channel: 1,
  referrerHost: 1,
  startedAt: 1,
  funnel: 1,
} as const;

export async function recordSiteAnalytics(
  input: SiteAnalyticsCollectInput,
  { headers, userId }: RequestContext,
) {
  // A dev server often points at the live database; its visits aren't
  // customers. Set ANALYTICS_RECORD_IN_DEV=true to test the tracking itself.
  if (
    process.env.NODE_ENV === "development" &&
    process.env.ANALYTICS_RECORD_IN_DEV !== "true"
  ) {
    return;
  }

  const userAgent = headers.get("user-agent");
  if (isBotUserAgent(userAgent)) return;

  const now = new Date();

  switch (input.kind) {
    case "anonymous":
      await collections.sitePageview.insertOne({
        _id: newId(),
        anonymous: true,
        sessionId: null,
        visitorId: null,
        path: input.path,
        createdAt: now,
        engagedMs: null,
        deviceType: null,
        os: null,
        region: null,
        city: null,
        countryCode: null,
        channel: null,
      });
      return;

    case "leave": {
      const before = await collections.sitePageview.findOneAndUpdate(
        { _id: input.pageviewId, sessionId: input.sessionId },
        { $max: { engagedMs: input.engagedMs } },
        { returnDocument: "before", projection: { engagedMs: 1 } },
      );
      if (!before) return;
      const added = input.engagedMs - (before.engagedMs ?? 0);
      if (added > 0) {
        await collections.siteSession.updateOne(
          { _id: input.sessionId },
          { $inc: { engagedMs: added } },
        );
      }
      return;
    }

    case "ping":
      await collections.siteSession.updateOne(
        { _id: input.sessionId, visitorId: input.visitorId },
        { $set: { lastSeenAt: now } },
      );
      return;

    case "vitals": {
      const values = Object.fromEntries(
        (["lcp", "inp", "cls", "fcp", "ttfb"] as const)
          .filter((name) => typeof input[name] === "number")
          .map((name) => [`vitals.${name}`, input[name]]),
      );
      if (Object.keys(values).length === 0) return;
      await collections.sitePageview.updateOne(
        { _id: input.pageviewId, sessionId: input.sessionId },
        { $set: values },
      );
      return;
    }

    case "search":
    case "contact_click":
    case "profile_view": {
      const funnel =
        input.kind === "search"
          ? { "funnel.searched": true }
          : input.kind === "profile_view"
            ? { "funnel.viewedProfile": true }
            : {
                "funnel.contactIntent": true,
                ...(input.contact.signedIn && userId
                  ? { "funnel.contacted": true }
                  : {}),
              };
      const session = await collections.siteSession.findOneAndUpdate(
        { _id: input.sessionId, visitorId: input.visitorId },
        { $set: { lastSeenAt: now, ...funnel } },
        { projection: SESSION_PROJECTION },
      );
      if (!session) return;

      await collections.siteEvent.insertOne({
        _id: newId(),
        type: input.kind,
        sessionId: input.sessionId,
        visitorId: input.visitorId,
        path: input.path,
        createdAt: now,
        photographerId:
          input.kind === "profile_view"
            ? input.photographerId
            : input.kind === "contact_click"
              ? input.contact.photographerId
              : null,
        search:
          input.kind === "search"
            ? {
                ...input.search,
                query: input.search.query?.toLowerCase() || null,
              }
            : null,
        contact:
          input.kind === "contact_click"
            ? { ...input.contact, signedIn: input.contact.signedIn && !!userId }
            : null,
        deviceType: session.device?.type ?? null,
        os: session.device?.os ?? null,
        region: session.geo?.region ?? null,
        city: session.geo?.city ?? null,
        countryCode: session.geo?.countryCode ?? null,
        channel: session.channel ?? null,
        referrerHost: session.referrerHost ?? null,
      });
      return;
    }

    case "pageview":
      await recordPageview(input, { headers, userId, userAgent, now });
      return;
  }
}

async function recordPageview(
  input: Extract<SiteAnalyticsCollectInput, { kind: "pageview" }>,
  {
    headers,
    userId,
    userAgent,
    now,
  }: RequestContext & { userAgent: string | null; now: Date },
) {
  const isProfile = PROFILE_PATH.test(input.path);

  let session = await collections.siteSession.findOneAndUpdate(
    { _id: input.sessionId, visitorId: input.visitorId },
    {
      $inc: { pageviews: 1 },
      $set: {
        lastSeenAt: now,
        exitPath: input.path,
        ...(userId ? { userId } : {}),
        ...(isProfile ? { "funnel.viewedProfile": true } : {}),
      },
    },
    { returnDocument: "after", projection: SESSION_PROJECTION },
  );

  if (!session) {
    const referrerHost = referrerHostOf(input.referrer);
    const doc: SiteSessionDoc = {
      _id: input.sessionId,
      visitorId: input.visitorId,
      userId,
      isNewVisitor: input.isNewVisitor,
      startedAt: now,
      lastSeenAt: now,
      pageviews: 1,
      engagedMs: 0,
      entryPath: input.path,
      exitPath: input.path,
      referrerHost: referrerHost === ownHost ? null : referrerHost,
      channel: classifyChannel(referrerHost, input.utm),
      utmSource: input.utm?.source || null,
      utmMedium: input.utm?.medium || null,
      utmCampaign: input.utm?.campaign || null,
      device: {
        ...parseDevice(userAgent ?? "", input.client),
        connection: input.client.connection ?? null,
        saveData: input.client.saveData ?? null,
      },
      geo:
        (await resolveIpGeo(headers)) ?? geoFromTimezone(input.client.timezone),
      locality: null,
      funnel: {
        searched: false,
        viewedProfile: isProfile,
        contactIntent: false,
        contacted: false,
        signedUp: false,
      },
    };

    try {
      await collections.siteSession.insertOne(doc);
      session = doc;
    } catch (error) {
      // Another tab started the same visit a moment earlier.
      if (!isDuplicateKeyError(error)) throw error;
      session = await collections.siteSession.findOneAndUpdate(
        { _id: input.sessionId, visitorId: input.visitorId },
        {
          $inc: { pageviews: 1 },
          $set: {
            lastSeenAt: now,
            exitPath: input.path,
            ...(isProfile ? { "funnel.viewedProfile": true } : {}),
          },
        },
        { returnDocument: "after", projection: SESSION_PROJECTION },
      );
      if (!session) return;
    }
  }

  if (userId && !session.funnel?.signedUp) {
    const user = await collections.user.findOne(
      { _id: userId },
      { projection: { createdAt: 1 } },
    );
    if (
      user?.createdAt &&
      user.createdAt.getTime() >= session.startedAt.getTime() - SIGNUP_GRACE_MS
    ) {
      await collections.siteSession.updateOne(
        { _id: input.sessionId },
        { $set: { "funnel.signedUp": true } },
      );
    }
  }

  const pageview: SitePageviewDoc = {
    _id: input.pageviewId,
    anonymous: false,
    sessionId: input.sessionId,
    visitorId: input.visitorId,
    path: input.path,
    createdAt: now,
    engagedMs: null,
    deviceType: session.device?.type ?? null,
    os: session.device?.os ?? null,
    region: session.geo?.region ?? null,
    city: session.geo?.city ?? null,
    countryCode: session.geo?.countryCode ?? null,
    channel: session.channel ?? null,
    connection: session.device?.connection ?? null,
  };

  try {
    await collections.sitePageview.insertOne(pageview);
  } catch (error) {
    // A retried request for a page view that was already stored.
    if (!isDuplicateKeyError(error)) throw error;
  }
}

/**
 * Turns browser coordinates into a locality. Stored on the visit only when
 * the visitor hasn't declined analytics (ids present); otherwise it is just
 * a lookup for the "Use my location" filter.
 */
export async function recordSiteLocation(input: SiteAnalyticsLocationInput) {
  const place = await reverseGeocode(input.latitude, input.longitude);

  if (input.visitorId && input.sessionId) {
    await collections.siteSession.updateOne(
      { _id: input.sessionId, visitorId: input.visitorId },
      {
        $set: {
          locality: {
            ...place,
            accuracyMeters:
              input.accuracyMeters === null
                ? null
                : Math.round(input.accuracyMeters),
            capturedAt: new Date(),
          },
        },
      },
    );
  }

  return {
    locality: place.locality,
    city: place.city,
    region: place.region,
  };
}

/** Erases everything recorded for a browser (when analytics is declined). */
export async function forgetSiteVisitor(visitorId: string) {
  await Promise.all([
    collections.siteSession.deleteMany({ visitorId }),
    collections.sitePageview.deleteMany({ visitorId }),
    collections.siteEvent.deleteMany({ visitorId }),
  ]);
}
