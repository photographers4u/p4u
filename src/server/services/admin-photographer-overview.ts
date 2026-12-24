import "server-only";

import { parseTrafficFilters } from "@/lib/traffic-filters";
import { collections } from "@/server/db";
import { cacheAdminMetrics } from "@/server/lib/admin-metrics-cache";
import {
  getEngagementForPhotographers,
  getPhotographerLeaderboard,
} from "@/server/services/admin-photographer-engagement";
import {
  type AdminPhotographerIssue,
  PHOTOGRAPHER_STALE_THRESHOLD_DAYS,
} from "@/zod/schema/photographer";

const DAY = 24 * 60 * 60 * 1000;
const dateFormatter = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeZone: "Asia/Kolkata",
});

/** A live profile needs at least this many portfolio photos to look complete. */
export const MIN_PORTFOLIO_PHOTOS = 6;
/** A bio shorter than this rarely tells clients anything. */
export const MIN_BIO_LENGTH = 80;
/** A new enquiry left in "New" this long counts as unanswered. */
const UNANSWERED_AFTER_HOURS = 48;
/** A draft untouched this long is treated as abandoned. */
const ABANDONED_DRAFT_DAYS = 14;

export const ONBOARDING_STEP_TITLES: Record<number, string> = {
  1: "Profile details",
  2: "Avatar",
  3: "Specialities",
  4: "Review photos",
  5: "Contact details",
};

export type HealthRow = {
  _id: string;
  userId: string;
  name: string | null;
  status: string | null;
  isPublished: boolean;
  isFeatured: boolean;
  hasAvatar: boolean;
  bioLength: number;
  locationCity: string | null;
  hasExperience: boolean;
  hasVideo: boolean;
  onboardingStep: number;
  createdAt: Date;
  updatedAt: Date;
  reviewedAt: Date | null;
  uploads: number;
  specialities: number;
  phone: string | null;
  emailVerified: boolean;
};

/** Every photographer with what their profile has and lacks. */
export async function getHealthRows(match: Record<string, unknown> = {}) {
  return collections.photographer
    .aggregate<HealthRow>([
      { $match: match },
      {
        $lookup: {
          from: collections.photographerUpload.collectionName,
          localField: "_id",
          foreignField: "photographerId",
          pipeline: [{ $count: "n" }],
          as: "uploadCount",
        },
      },
      {
        $lookup: {
          from: collections.photographerSpeciality.collectionName,
          localField: "_id",
          foreignField: "photographerId",
          pipeline: [{ $count: "n" }],
          as: "specialityCount",
        },
      },
      {
        $lookup: {
          from: collections.photographerContact.collectionName,
          localField: "_id",
          foreignField: "photographerId",
          pipeline: [{ $project: { phone: 1, emailVerified: 1 } }],
          as: "contact",
        },
      },
      {
        $project: {
          userId: 1,
          name: 1,
          status: { $ifNull: ["$status", "draft"] },
          isPublished: 1,
          isFeatured: { $ifNull: ["$isFeatured", false] },
          hasAvatar: { $gt: [{ $strLenCP: { $ifNull: ["$avatar", ""] } }, 0] },
          bioLength: { $strLenCP: { $ifNull: ["$bio", ""] } },
          locationCity: 1,
          hasExperience: {
            $ne: [{ $ifNull: ["$experienceYears", null] }, null],
          },
          hasVideo: {
            $or: [
              {
                $gt: [{ $strLenCP: { $ifNull: ["$instagramReelUrl", ""] } }, 0],
              },
              {
                $gt: [{ $strLenCP: { $ifNull: ["$youtubeVideoUrl", ""] } }, 0],
              },
            ],
          },
          onboardingStep: 1,
          createdAt: 1,
          updatedAt: 1,
          reviewedAt: 1,
          uploads: { $ifNull: [{ $first: "$uploadCount.n" }, 0] },
          specialities: { $ifNull: [{ $first: "$specialityCount.n" }, 0] },
          phone: { $first: "$contact.phone" },
          emailVerified: {
            $ifNull: [{ $first: "$contact.emailVerified" }, false],
          },
        },
      },
    ])
    .toArray();
}

export type ProfileCheck = { key: string; label: string; done: boolean };

/** What a complete public profile has; the score is the share done. */
export function profileChecks(row: HealthRow): ProfileCheck[] {
  return [
    { key: "photo", label: "Profile photo", done: row.hasAvatar },
    {
      key: "portfolio",
      label: `At least ${MIN_PORTFOLIO_PHOTOS} portfolio photos`,
      done: row.uploads >= MIN_PORTFOLIO_PHOTOS,
    },
    {
      key: "specialities",
      label: "Specialities with prices",
      done: row.specialities > 0,
    },
    {
      key: "bio",
      label: `A bio of ${MIN_BIO_LENGTH}+ characters`,
      done: row.bioLength >= MIN_BIO_LENGTH,
    },
    { key: "city", label: "City", done: Boolean(row.locationCity) },
    {
      key: "experience",
      label: "Years of experience",
      done: row.hasExperience,
    },
    { key: "phone", label: "Phone number", done: Boolean(row.phone) },
    {
      key: "video",
      label: "Showreel (Instagram or YouTube)",
      done: row.hasVideo,
    },
  ];
}

export function profileScore(checks: ProfileCheck[]) {
  return checks.filter((check) => check.done).length / checks.length;
}

const isLive = (row: HealthRow) => row.isPublished;

/** Which photographers each action item covers. */
/**
 * Profiles viewed by a real person (browser-counted) in the last 30 days,
 * and when that counting began. The older server count includes bots, so
 * it can't tell an unseen profile from one only crawlers visit.
 */
async function getViewedRecently() {
  const since = new Date(Date.now() - 30 * DAY);
  const [viewed, first] = await Promise.all([
    collections.siteEvent.distinct("photographerId", {
      type: "profile_view",
      createdAt: { $gte: since },
    }),
    collections.siteEvent.findOne(
      { type: "profile_view" },
      { sort: { createdAt: 1 }, projection: { createdAt: 1 } },
    ),
  ]);
  return {
    viewed: new Set(
      viewed.filter((id): id is string => typeof id === "string"),
    ),
    countingSince: first?.createdAt ?? null,
  };
}

async function getIssueSets(rows: HealthRow[], only?: AdminPhotographerIssue) {
  const now = Date.now();
  const live = rows.filter(isLive);
  const wants = (issue: AdminPhotographerIssue) => !only || only === issue;

  const views = wants("no_views")
    ? await getViewedRecently()
    : { viewed: new Set<string>(), countingSince: null };

  // Studios with an enquiry still "New" after 48 hours.
  const unansweredStudios = !wants("unanswered_enquiries")
    ? []
    : await collections.studioEnquiry
        .aggregate<{ _id: string; count: number; oldest: Date }>([
          {
            $match: {
              status: "new",
              receivedAt: {
                $lt: new Date(now - UNANSWERED_AFTER_HOURS * 60 * 60 * 1000),
              },
            },
          },
          {
            $group: {
              _id: "$studioId",
              count: { $sum: 1 },
              oldest: { $min: "$receivedAt" },
            },
          },
        ])
        .toArray();
  const studios = unansweredStudios.length
    ? await collections.studio
        .find(
          { _id: { $in: unansweredStudios.map((row) => row._id) } },
          { projection: { ownerId: 1 } },
        )
        .toArray()
    : [];
  const unansweredOwners = new Set(studios.map((studio) => studio.ownerId));
  const unansweredEnquiries = unansweredStudios.reduce(
    (sum, row) => sum + row.count,
    0,
  );

  const sets: Record<AdminPhotographerIssue, string[]> = {
    no_photo: live.filter((row) => !row.hasAvatar).map((row) => row._id),
    thin_portfolio: live
      .filter((row) => row.uploads < MIN_PORTFOLIO_PHOTOS)
      .map((row) => row._id),
    no_specialities: live
      .filter((row) => row.specialities === 0)
      .map((row) => row._id),
    short_bio: live
      .filter((row) => row.bioLength < MIN_BIO_LENGTH)
      .map((row) => row._id),
    no_city: live.filter((row) => !row.locationCity).map((row) => row._id),
    no_views: views.countingSince
      ? live.filter((row) => !views.viewed.has(row._id)).map((row) => row._id)
      : [],
    unanswered_enquiries: rows
      .filter((row) => unansweredOwners.has(row.userId))
      .map((row) => row._id),
    abandoned_drafts: rows
      .filter(
        (row) =>
          row.status === "draft" &&
          now - row.updatedAt.getTime() > ABANDONED_DRAFT_DAYS * DAY,
      )
      .map((row) => row._id),
  };

  return { sets, unansweredEnquiries, countingSince: views.countingSince };
}

/** Photographer ids for one action-item filter on the list. */
export async function getIssuePhotographerIds(issue: AdminPhotographerIssue) {
  const rows = await getHealthRows();
  const { sets } = await getIssueSets(rows, issue);
  return sets[issue];
}

export const ISSUE_LABELS: Record<AdminPhotographerIssue, string> = {
  no_photo: "Live without a profile photo",
  thin_portfolio: `Live with fewer than ${MIN_PORTFOLIO_PHOTOS} portfolio photos`,
  no_specialities: "Live without specialities or prices",
  short_bio: "Live with a missing or very short bio",
  no_city: "Live without a city",
  no_views: "Live but not viewed in 30 days",
  unanswered_enquiries: `Enquiries unanswered for ${UNANSWERED_AFTER_HOURS}h+`,
  abandoned_drafts: `Drafts untouched for ${ABANDONED_DRAFT_DAYS}+ days`,
};

export type ActionItem = {
  key: string;
  severity: "high" | "medium" | "low";
  title: string;
  detail: string;
  count: number;
  /** Query for the photographer list. */
  href: string;
  cta: string;
};

async function loadAdminPhotographerOverview() {
  const now = Date.now();
  const rows = await getHealthRows();
  const [
    { sets, unansweredEnquiries, countingSince },
    leaderboard,
    searchesByCity,
  ] = await Promise.all([
    getIssueSets(rows),
    getPhotographerLeaderboard(parseTrafficFilters({ range: "30d" }), {
      sort: "views",
      query: "",
      limit: 5,
    }),
    collections.siteEvent
      .aggregate<{ _id: string; searches: number; zero: number }>([
        {
          $match: {
            type: "search",
            createdAt: { $gte: new Date(now - 30 * DAY) },
            "search.location": { $type: "string" },
          },
        },
        {
          $group: {
            _id: "$search.location",
            searches: { $sum: 1 },
            zero: {
              $sum: { $cond: [{ $eq: ["$search.resultCount", 0] }, 1, 0] },
            },
          },
        },
      ])
      .toArray(),
  ]);

  const byStatus = (status: string) =>
    rows.filter((row) => row.status === status);
  const live = rows.filter(isLive);
  const inReview = rows.filter(
    (row) =>
      row.status === "submitted" || row.status === "pending_verification",
  );
  const oldestWaitingDays = inReview.length
    ? Math.floor(
        (now - Math.min(...inReview.map((row) => row.updatedAt.getTime()))) /
          DAY,
      )
    : 0;
  const staleCutoff = now - PHOTOGRAPHER_STALE_THRESHOLD_DAYS * DAY;
  const stale = rows.filter(
    (row) =>
      ["submitted", "pending_verification", "on_hold"].includes(
        row.status ?? "",
      ) && row.updatedAt.getTime() < staleCutoff,
  );

  const inWindow = (date: Date | null, from: number, to: number) =>
    date !== null && date.getTime() >= from && date.getTime() < to;
  const last30 = now - 30 * DAY;
  const prev30 = now - 60 * DAY;
  const approvedRows = byStatus("approved");

  // Profile health across live profiles.
  const liveScores = live.map((row) => profileScore(profileChecks(row)));
  const averageScore = liveScores.length
    ? liveScores.reduce((sum, score) => sum + score, 0) / liveScores.length
    : null;
  const complete = liveScores.filter((score) => score === 1).length;

  // Median days from sign-up to approval, for approvals in the last 90 days.
  const approvalDays = approvedRows
    .filter((row) => inWindow(row.reviewedAt, now - 90 * DAY, now))
    .map(
      (row) =>
        ((row.reviewedAt?.getTime() ?? 0) - row.createdAt.getTime()) / DAY,
    )
    .filter((days) => days >= 0)
    .sort((a, b) => a - b);
  const medianApprovalDays = approvalDays.length
    ? approvalDays[Math.floor(approvalDays.length / 2)]
    : null;

  const featured = live.filter((row) => row.isFeatured).length;
  const submitted = byStatus("submitted");
  const pendingVerification = byStatus("pending_verification");
  const staleOnHold = stale.filter((row) => row.status === "on_hold");
  const waitingDetail = (list: HealthRow[]) => {
    if (list.length === 0) return "";
    const oldest = Math.floor(
      (now - Math.min(...list.map((row) => row.updatedAt.getTime()))) / DAY,
    );
    const stuck = list.filter(
      (row) => row.updatedAt.getTime() < staleCutoff,
    ).length;
    return `Oldest waiting ${oldest} day${oldest === 1 ? "" : "s"}${stuck ? `; ${stuck} untouched for ${PHOTOGRAPHER_STALE_THRESHOLD_DAYS}+ days` : ""}. Quick decisions keep new photographers engaged.`;
  };
  const href = (query: string) => `/admin/photographers?${query}`;

  const actionItems: ActionItem[] = [
    {
      key: "submitted",
      severity: "high",
      title: "Submitted, waiting for review",
      detail: waitingDetail(submitted),
      count: submitted.length,
      href: href("status=submitted&sort=updated_asc"),
      cta: "Review",
    },
    {
      key: "pending_verification",
      severity: "high",
      title: "Waiting for verification",
      detail: waitingDetail(pendingVerification),
      count: pendingVerification.length,
      href: href("status=pending_verification&sort=updated_asc"),
      cta: "Verify",
    },
    {
      key: "on_hold",
      severity: "medium",
      title: `On hold for ${PHOTOGRAPHER_STALE_THRESHOLD_DAYS}+ days`,
      detail:
        "Sent back for changes and not updated since. Follow up or close them.",
      count: staleOnHold.length,
      href: href("status=on_hold&stale=1"),
      cta: "Follow up",
    },
    {
      key: "unanswered_enquiries",
      severity: "high",
      title: ISSUE_LABELS.unanswered_enquiries,
      detail: `${unansweredEnquiries} client enquir${unansweredEnquiries === 1 ? "y is" : "ies are"} still marked New. Slow replies lose bookings; nudge these photographers.`,
      count: sets.unanswered_enquiries.length,
      href: href("issue=unanswered_enquiries"),
      cta: "See photographers",
    },
    {
      key: "no_photo",
      severity: "medium",
      title: ISSUE_LABELS.no_photo,
      detail:
        "Profiles without a face or logo get far fewer clicks in search results.",
      count: sets.no_photo.length,
      href: href("issue=no_photo"),
      cta: "Fix profiles",
    },
    {
      key: "thin_portfolio",
      severity: "medium",
      title: ISSUE_LABELS.thin_portfolio,
      detail:
        "Clients judge photographers on their work; thin portfolios rarely get contacted.",
      count: sets.thin_portfolio.length,
      href: href("issue=thin_portfolio"),
      cta: "Fix profiles",
    },
    {
      key: "no_specialities",
      severity: "medium",
      title: ISSUE_LABELS.no_specialities,
      detail:
        "Without specialities these profiles don't show up when clients filter.",
      count: sets.no_specialities.length,
      href: href("issue=no_specialities"),
      cta: "Fix profiles",
    },
    {
      key: "no_views",
      severity: "medium",
      title: ISSUE_LABELS.no_views,
      detail: countingSince
        ? `${countingSince.getTime() > now - 30 * DAY ? `Counting real visitors since ${dateFormatter.format(countingSince)}, so this shrinks as data builds up. ` : ""}Consider featuring them, improving their cover photos or checking their city.`
        : "Consider featuring them, improving their cover photos or checking their city.",
      count: sets.no_views.length,
      href: href("issue=no_views"),
      cta: "See profiles",
    },
    {
      key: "short_bio",
      severity: "low",
      title: ISSUE_LABELS.short_bio,
      detail: `A bio under ${MIN_BIO_LENGTH} characters doesn't help clients choose.`,
      count: sets.short_bio.length,
      href: href("issue=short_bio"),
      cta: "See profiles",
    },
    {
      key: "no_city",
      severity: "low",
      title: ISSUE_LABELS.no_city,
      detail: "These never appear in city searches or city pages.",
      count: sets.no_city.length,
      href: href("issue=no_city"),
      cta: "Fix profiles",
    },
    {
      key: "abandoned_drafts",
      severity: "low",
      title: ISSUE_LABELS.abandoned_drafts,
      detail:
        "Sign-ups that stopped part-way through onboarding. A reminder could bring them back.",
      count: sets.abandoned_drafts.length,
      href: href("issue=abandoned_drafts"),
      cta: "See drafts",
    },
    {
      key: "featured",
      severity: "low",
      title: "Few featured photographers",
      detail: `${featured} live profile${featured === 1 ? " is" : "s are"} featured on the home page. Featuring 8–12 strong profiles keeps the carousel fresh.`,
      count: featured < 8 ? 8 - featured : 0,
      href: href("status=approved"),
      cta: "Pick profiles",
    },
  ];

  // Drafts by the step they stopped at.
  const drafts = byStatus("draft");
  const onboarding = Object.entries(ONBOARDING_STEP_TITLES).map(
    ([step, title]) => ({
      step: Number(step),
      title,
      count: drafts.filter((row) => row.onboardingStep === Number(step)).length,
    }),
  );

  // Supply (live photographers) against demand (searches) per city.
  const liveByCity = new Map<string, number>();
  for (const row of live) {
    const city = row.locationCity ?? "No city";
    liveByCity.set(city, (liveByCity.get(city) ?? 0) + 1);
  }
  const cities = new Set([
    ...liveByCity.keys(),
    ...searchesByCity.map((row) => row._id),
  ]);
  const supply = [...cities]
    .map((city) => {
      const demand = searchesByCity.find((row) => row._id === city);
      const photographers = liveByCity.get(city) ?? 0;
      return {
        city,
        photographers,
        searches: demand?.searches ?? 0,
        zeroResults: demand?.zero ?? 0,
        searchesPerPhotographer:
          photographers > 0 && demand ? demand.searches / photographers : null,
      };
    })
    .sort(
      (a, b) => b.searches - a.searches || b.photographers - a.photographers,
    )
    .slice(0, 12);

  return {
    totals: {
      all: rows.length,
      live: live.length,
      featured,
      inReview: inReview.length,
      oldestWaitingDays,
      onHold: byStatus("on_hold").length,
      rejected: byStatus("rejected").length,
      drafts: drafts.length,
      newSignups: rows.filter((row) => inWindow(row.createdAt, last30, now))
        .length,
      previousSignups: rows.filter((row) =>
        inWindow(row.createdAt, prev30, last30),
      ).length,
      approvals: approvedRows.filter((row) =>
        inWindow(row.reviewedAt, last30, now),
      ).length,
      previousApprovals: approvedRows.filter((row) =>
        inWindow(row.reviewedAt, prev30, last30),
      ).length,
      medianApprovalDays,
      averageScore,
      complete,
    },
    pipeline: [
      { key: "draft", label: "Drafts (onboarding)", count: drafts.length },
      {
        key: "submitted",
        label: "Submitted",
        count: byStatus("submitted").length,
      },
      {
        key: "pending_verification",
        label: "Pending verification",
        count: byStatus("pending_verification").length,
      },
      { key: "on_hold", label: "On hold", count: byStatus("on_hold").length },
      { key: "approved", label: "Approved", count: approvedRows.length },
      {
        key: "rejected",
        label: "Rejected",
        count: byStatus("rejected").length,
      },
    ],
    onboarding,
    actionItems: actionItems
      .filter((item) => item.count > 0)
      .sort((a, b) => {
        const order = { high: 0, medium: 1, low: 2 };
        return order[a.severity] - order[b.severity] || b.count - a.count;
      }),
    engagement: leaderboard.totals,
    topPhotographers: leaderboard.rows,
    supply,
  };
}

export type AdminPhotographerOverview = Awaited<
  ReturnType<typeof getAdminPhotographerOverview>
>;

/** Profile health and 30-day engagement for the rows on one list page. */
export async function getListRowExtras(photographerIds: string[]) {
  if (photographerIds.length === 0) return new Map();
  const [rows, engagement] = await Promise.all([
    getHealthRows({ _id: { $in: photographerIds } }),
    getEngagementForPhotographers(
      photographerIds,
      parseTrafficFilters({ range: "30d" }),
    ),
  ]);
  const byId = new Map(engagement.map((row) => [row.photographerId, row]));
  return new Map(
    rows.map((row) => {
      const checks = profileChecks(row);
      const stats = byId.get(row._id);
      return [
        row._id,
        {
          score: profileScore(checks),
          missing: checks
            .filter((check) => !check.done)
            .map((check) => check.label),
          views: stats?.views ?? 0,
          legacyViews: stats?.legacyViews ?? 0,
          enquiries: stats?.p4uEnquiries ?? 0,
          landingEnquiries: stats?.landingEnquiries ?? 0,
        },
      ];
    }),
  );
}

export type ListRowExtras = {
  score: number;
  missing: string[];
  views: number;
  legacyViews: number;
  enquiries: number;
  landingEnquiries: number;
};

/** Health checklist and action items for one photographer's admin page. */
export async function getPhotographerHealth(photographerId: string) {
  const [row] = await getHealthRows({ _id: photographerId });
  if (!row) return null;
  const checks = profileChecks(row);
  const [engagement] = await getEngagementForPhotographers(
    [photographerId],
    parseTrafficFilters({ range: "30d" }),
  );
  const studio = await collections.studio.findOne(
    { ownerId: row.userId },
    { projection: { _id: 1 } },
  );
  const unanswered = studio
    ? await collections.studioEnquiry.countDocuments({
        studioId: studio._id,
        status: "new",
        receivedAt: {
          $lt: new Date(Date.now() - UNANSWERED_AFTER_HOURS * 60 * 60 * 1000),
        },
      })
    : 0;
  const daysSinceUpdate = Math.floor(
    (Date.now() - row.updatedAt.getTime()) / DAY,
  );

  const actions: string[] = [];
  for (const check of checks) {
    if (!check.done && check.key !== "video")
      actions.push(`Add: ${check.label.toLowerCase()}`);
  }
  if (unanswered > 0) {
    actions.unshift(
      `${unanswered} enquir${unanswered === 1 ? "y" : "ies"} unanswered for ${UNANSWERED_AFTER_HOURS}h+: remind them to reply`,
    );
  }
  if (
    ["submitted", "pending_verification", "on_hold"].includes(
      row.status ?? "",
    ) &&
    daysSinceUpdate >= PHOTOGRAPHER_STALE_THRESHOLD_DAYS
  ) {
    actions.unshift(`Waiting on a review decision for ${daysSinceUpdate} days`);
  }
  if (
    row.isPublished &&
    engagement &&
    engagement.views === 0 &&
    engagement.legacyViews === 0
  ) {
    actions.push(
      "No profile views in 30 days: consider featuring or improving the cover photos",
    );
  }

  return {
    checks,
    score: profileScore(checks),
    actions,
    engagement: engagement ?? null,
    unanswered,
  };
}

/** Cached for a few minutes; staff actions clear it (admin-metrics-cache). */
export const getAdminPhotographerOverview = cacheAdminMetrics(
  "photographer-overview",
  loadAdminPhotographerOverview,
);
