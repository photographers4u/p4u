import "server-only";

import { ADMIN_PANEL_ROLES } from "@/lib/admin-role";
import { collections } from "@/server/db";

/** A visit this recent may not have reported its time on screen yet. */
const SETTLE_MS = 5 * 60 * 1000;

/**
 * Browsers that shouldn't count as customers in a period:
 * - staff: ever signed in with an admin panel account;
 * - automated: every visit was one page, on something other than a phone,
 *   with no time on screen. Crawlers that look like normal browsers behave
 *   this way; a person's browser reports at least some visible time.
 */
export async function getExcludedVisitors(since: Date, until: Date) {
  const staffUsers = await collections.user
    .find({ role: { $in: [...ADMIN_PANEL_ROLES] } }, { projection: { _id: 1 } })
    .toArray();

  const [staff, automated] = await Promise.all([
    collections.siteSession.distinct("visitorId", {
      userId: { $in: staffUsers.map((user) => user._id) },
    }),
    collections.siteSession
      .aggregate<{ _id: string }>([
        { $match: { startedAt: { $gte: since, $lt: until } } },
        {
          $group: {
            _id: "$visitorId",
            pageviews: { $max: "$pageviews" },
            engagedMs: { $max: "$engagedMs" },
            lastSeenAt: { $max: "$lastSeenAt" },
            phone: { $max: { $eq: ["$device.type", "mobile"] } },
          },
        },
        {
          $match: {
            pageviews: { $lte: 1 },
            engagedMs: { $lte: 0 },
            phone: false,
            lastSeenAt: { $lt: new Date(Date.now() - SETTLE_MS) },
          },
        },
        { $project: { _id: 1 } },
      ])
      .toArray(),
  ]);

  return { staff, automated: automated.map((row) => row._id) };
}
