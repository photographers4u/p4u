import "server-only";

import { ADMIN_PANEL_ROLES } from "@/lib/admin-role";
import { getContactEmail, normalizePhoneNumber } from "@/lib/phone";
import {
  SALES_WINDOW_DAYS,
  type SalesSegment,
  type SalesSort,
} from "@/lib/sales-segments";
import { collections } from "@/server/db";
import { photographerEngagementDal } from "@/server/db/dal/photographer-engagement-report";
import { studioBillingDal } from "@/server/db/dal/studio-billing";
import { subscriptionStatusGroup } from "@/server/services/admin-studio-billing";

const DAY = 24 * 60 * 60 * 1000;
const STUDIO_PATH = /^\/studio(\/|$)/;

export type SalesProspect = {
  /** Photographer profile id, or `user:<id>` for sign-ups with no profile. */
  key: string;
  photographerId: string | null;
  userId: string;
  name: string;
  slug: string | null;
  city: string | null;
  /** Profile workflow status; null when there is no profile. */
  status: string | null;
  isPublished: boolean;
  onboardingStep: number | null;
  signedUpAt: Date;

  /** Best number to WhatsApp, E.164 when it parses as an Indian mobile. */
  phone: string | null;
  phoneSource: "login" | "profile" | "studio" | null;
  email: string | null;

  // Marketplace engagement, last SALES_WINDOW_DAYS days.
  views: number;
  visitors: number;
  calls: number;
  emails: number;
  /** Signed-out visitors who tapped Call/Email and hit the sign-in wall. */
  gated: number;
  saves: number;
  /** Profile enquiry form + signed-in Call taps logged as leads. */
  p4uEnquiries: number;

  // Studio.
  studioId: string | null;
  /** The booking page record exists once Studio's Enquiries screen is opened. */
  openedStudio: boolean;
  bookingPageLive: boolean;
  bookingPageSlug: string | null;
  bookingPageVisits: number;
  bookingPageEnquiries: number;
  /** Enquiries the photographer typed into Studio themselves (all time). */
  manualEnquiries: number;
  quotations: number;
  projects: number;
  /** Studio visits (sessions with a /studio page), cookie-consented only. */
  studioSessions: number;
  lastStudioActivityAt: Date | null;
  subscriptionStatus: string | null;

  /** Latest of sign-in, site visit and Studio activity. */
  lastActiveAt: Date | null;

  segment: SalesSegment;
  /** Plain-language reason for the segment, e.g. "12 views · 2 enquiries". */
  reason: string;
};

type Counts = { count: number; last: Date | null };

const latest = (...dates: (Date | null | undefined)[]) =>
  dates.reduce<Date | null>(
    (max, date) => (date && (!max || date > max) ? date : max),
    null,
  );

function plural(count: number, word: string) {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

async function countsByStudio(
  collection:
    | typeof collections.studioQuotation
    | typeof collections.studioProject,
  studioIds: string[],
) {
  const rows = await collection
    .aggregate<{ _id: string; count: number; last: Date | null }>([
      { $match: { studioId: { $in: studioIds } } },
      {
        $group: {
          _id: "$studioId",
          count: { $sum: 1 },
          last: { $max: "$createdAt" },
        },
      },
    ])
    .toArray();
  return new Map<string, Counts>(
    rows.map((row) => [row._id, { count: row.count, last: row.last }]),
  );
}

async function manualEnquiriesByStudio(studioIds: string[]) {
  const rows = await collections.studioEnquiry
    .aggregate<{ _id: string; count: number; last: Date | null }>([
      {
        $match: {
          studioId: { $in: studioIds },
          $or: [{ channel: "manual" }, { channel: { $exists: false } }],
        },
      },
      {
        $group: {
          _id: "$studioId",
          count: { $sum: 1 },
          last: { $max: "$createdAt" },
        },
      },
    ])
    .toArray();
  return new Map<string, Counts>(
    rows.map((row) => [row._id, { count: row.count, last: row.last }]),
  );
}

/** Last site visit and Studio visits per signed-in user (analytics). */
async function siteActivityByUser(userIds: string[], since: Date) {
  const sessions = await collections.siteSession
    .find(
      { userId: { $in: userIds }, startedAt: { $gte: since } },
      { projection: { userId: 1, lastSeenAt: 1 } },
    )
    .toArray();

  const sessionUser = new Map<string, string>();
  const lastSeen = new Map<string, Date>();
  for (const session of sessions) {
    if (!session.userId) continue;
    sessionUser.set(session._id, session.userId);
    const previous = lastSeen.get(session.userId);
    if (!previous || session.lastSeenAt > previous) {
      lastSeen.set(session.userId, session.lastSeenAt);
    }
  }

  const studioVisits = new Map<string, Counts>();
  if (sessionUser.size > 0) {
    const rows = await collections.sitePageview
      .aggregate<{ _id: string; last: Date }>([
        {
          $match: {
            sessionId: { $in: [...sessionUser.keys()] },
            path: { $regex: STUDIO_PATH },
          },
        },
        { $group: { _id: "$sessionId", last: { $max: "$createdAt" } } },
      ])
      .toArray();
    for (const row of rows) {
      const userId = sessionUser.get(row._id);
      if (!userId) continue;
      const entry = studioVisits.get(userId) ?? { count: 0, last: null };
      entry.count += 1;
      entry.last = latest(entry.last, row.last);
      studioVisits.set(userId, entry);
    }
  }

  return { lastSeen, studioVisits };
}

function pickPhone(
  ...candidates: [string | null | undefined, SalesProspect["phoneSource"]][]
) {
  for (const [raw, source] of candidates) {
    const value = raw?.trim();
    if (!value) continue;
    return { phone: normalizePhoneNumber(value) ?? value, source };
  }
  return { phone: null, source: null };
}

function classify(p: Omit<SalesProspect, "segment" | "reason">): {
  segment: SalesSegment;
  reason: string;
} {
  const group = p.subscriptionStatus
    ? subscriptionStatusGroup(p.subscriptionStatus)
    : null;
  if (group === "paying" || group === "trial" || group === "at_risk") {
    return {
      segment: "excluded",
      reason: `Studio customer (${p.subscriptionStatus?.replaceAll("_", " ")})`,
    };
  }
  if (p.status === "rejected") {
    return { segment: "excluded", reason: "Profile rejected" };
  }

  const studioUse: string[] = [];
  if (p.manualEnquiries > 0)
    studioUse.push(
      `${p.manualEnquiries} ${p.manualEnquiries === 1 ? "enquiry" : "enquiries"} added`,
    );
  if (p.quotations > 0) studioUse.push(plural(p.quotations, "quotation"));
  if (p.projects > 0) studioUse.push(plural(p.projects, "project"));
  if (p.bookingPageEnquiries > 0)
    studioUse.push(`${p.bookingPageEnquiries} via booking page`);
  if (studioUse.length === 0 && p.openedStudio) studioUse.push("opened Studio");
  if (studioUse.length === 0 && p.studioSessions > 0)
    studioUse.push(`visited Studio ${plural(p.studioSessions, "time")}`);

  const engagement: string[] = [];
  if (p.views > 0) engagement.push(plural(p.views, "view"));
  if (p.p4uEnquiries > 0)
    engagement.push(
      `${p.p4uEnquiries} ${p.p4uEnquiries === 1 ? "enquiry" : "enquiries"}`,
    );

  const isApproved = p.status === "approved";
  if (studioUse.length > 0 || (isApproved && engagement.length > 0)) {
    const parts = [...studioUse, ...(isApproved ? engagement : [])];
    return {
      segment: "warm",
      reason:
        group === "ended"
          ? `Ex-customer · ${parts.join(" · ")}`
          : parts.join(" · "),
    };
  }

  if (isApproved) {
    return {
      segment: "listed",
      reason: `Live, no views or enquiries in ${SALES_WINDOW_DAYS} days`,
    };
  }
  if (p.status === "submitted" || p.status === "on_hold") {
    return {
      segment: "listed",
      reason: p.status === "on_hold" ? "Profile on hold" : "Waiting for review",
    };
  }

  if (p.status === "pending_verification") {
    return { segment: "cold", reason: "Imported, not yet verified" };
  }
  if (p.photographerId === null) {
    return { segment: "cold", reason: "Signed up, never started a profile" };
  }
  return {
    segment: "cold",
    reason: `Draft, stopped at step ${p.onboardingStep ?? 1} of 5`,
  };
}

/** Everyone the Studio sales push could reach, classified into A/B/C. */
export async function getSalesProspects(): Promise<SalesProspect[]> {
  const now = new Date();
  const since = new Date(now.getTime() - SALES_WINDOW_DAYS * DAY);
  const window = { since, until: now };

  const photographers = await collections.photographer
    .find(
      {},
      {
        projection: {
          userId: 1,
          name: 1,
          slug: 1,
          locationCity: 1,
          status: 1,
          isPublished: 1,
          onboardingStep: 1,
          createdAt: 1,
        },
      },
    )
    .toArray();
  const profileUserIds = photographers.map((p) => p.userId);

  const users = await collections.user
    .find(
      {
        $or: [{ _id: { $in: profileUserIds } }, { role: "photographer" }],
      },
      {
        projection: {
          name: 1,
          email: 1,
          role: 1,
          banned: 1,
          phoneNumber: 1,
          createdAt: 1,
        },
      },
    )
    .toArray();
  const userById = new Map(users.map((u) => [u._id, u]));
  const staffIds = new Set(
    users
      .filter((u) =>
        (ADMIN_PANEL_ROLES as readonly string[]).includes(u.role ?? ""),
      )
      .map((u) => u._id),
  );

  const profileUsers = new Set(profileUserIds);
  const noProfileUsers = users.filter(
    (u) => u.role === "photographer" && !profileUsers.has(u._id),
  );
  const allUserIds = [...profileUserIds, ...noProfileUsers.map((u) => u._id)];
  const photographerIds = photographers.map((p) => p._id);

  const studios = await collections.studio
    .find(
      { ownerId: { $in: allUserIds } },
      { projection: { ownerId: 1, phone: 1, landingPage: 1 } },
    )
    .toArray();
  const studioByOwner = new Map(studios.map((s) => [s.ownerId, s]));
  const studioIds = studios.map((s) => s._id);

  const [
    viewStats,
    contacts,
    saves,
    enquiryStats,
    landingVisits,
    manual,
    quotations,
    projects,
    subscriptions,
    signIns,
    site,
  ] = await Promise.all([
    photographerEngagementDal.getViewStats({ window, segment: {} }),
    collections.photographerContact
      .find(
        { photographerId: { $in: photographerIds } },
        { projection: { photographerId: 1, phone: 1, email: 1 } },
      )
      .toArray(),
    collections.bookmark
      .aggregate<{ _id: string; count: number }>([
        {
          $match: {
            identifier: "photographer",
            value: { $in: photographerIds },
            createdAt: { $gte: since },
          },
        },
        { $group: { _id: "$value", count: { $sum: 1 } } },
      ])
      .toArray(),
    photographerEngagementDal.getEnquiryStats(window, studioIds),
    photographerEngagementDal.getLandingVisitTotals(window, studioIds),
    manualEnquiriesByStudio(studioIds),
    countsByStudio(collections.studioQuotation, studioIds),
    countsByStudio(collections.studioProject, studioIds),
    studioBillingDal.listSubscriptions(),
    collections.session
      .aggregate<{ _id: string; last: Date }>([
        { $match: { userId: { $in: allUserIds } } },
        { $group: { _id: "$userId", last: { $max: "$updatedAt" } } },
      ])
      .toArray(),
    siteActivityByUser(allUserIds, since),
  ]);

  const viewsById = new Map(viewStats.map((row) => [row.photographerId, row]));
  const contactById = new Map(contacts.map((c) => [c.photographerId, c]));
  const savesById = new Map(saves.map((row) => [row._id, row.count]));
  const enquiriesByStudio = new Map(enquiryStats.map((r) => [r.studioId, r]));
  const lastSignIn = new Map(signIns.map((row) => [row._id, row.last]));

  // Latest subscription per studio decides whether they're a customer.
  const subscriptionByStudio = new Map<string, { status: string; at: Date }>();
  for (const sub of subscriptions) {
    const current = subscriptionByStudio.get(sub.studioId);
    if (!current || sub.createdAt > current.at) {
      subscriptionByStudio.set(sub.studioId, {
        status: sub.status,
        at: sub.createdAt,
      });
    }
  }

  const build = (
    base: Pick<
      SalesProspect,
      | "key"
      | "photographerId"
      | "userId"
      | "name"
      | "slug"
      | "city"
      | "status"
      | "isPublished"
      | "onboardingStep"
      | "signedUpAt"
    >,
  ): SalesProspect => {
    const user = userById.get(base.userId);
    const studio = studioByOwner.get(base.userId);
    const contact = base.photographerId
      ? contactById.get(base.photographerId)
      : undefined;
    const stats = base.photographerId
      ? viewsById.get(base.photographerId)
      : undefined;
    const enquiries = studio ? enquiriesByStudio.get(studio._id) : undefined;
    const manualCounts = studio ? manual.get(studio._id) : undefined;
    const quoteCounts = studio ? quotations.get(studio._id) : undefined;
    const projectCounts = studio ? projects.get(studio._id) : undefined;
    const studioVisits = site.studioVisits.get(base.userId);
    const { phone, source } = pickPhone(
      [user?.phoneNumber, "login"],
      [contact?.phone, "profile"],
      [studio?.phone, "studio"],
    );

    const lastStudioActivityAt = latest(
      manualCounts?.last,
      quoteCounts?.last,
      projectCounts?.last,
      studioVisits?.last,
    );

    const prospect: Omit<SalesProspect, "segment" | "reason"> = {
      ...base,
      phone,
      phoneSource: source,
      email:
        getContactEmail(contact?.email) || getContactEmail(user?.email) || null,
      views: stats?.views ?? 0,
      visitors: stats?.visitors ?? 0,
      calls: stats?.calls ?? 0,
      emails: stats?.emails ?? 0,
      gated: stats?.gated ?? 0,
      saves: base.photographerId
        ? (savesById.get(base.photographerId) ?? 0)
        : 0,
      p4uEnquiries:
        (enquiries?.profileForm ?? 0) + (enquiries?.profileCall ?? 0),
      studioId: studio?._id ?? null,
      openedStudio: Boolean(studio?.landingPage),
      bookingPageLive: Boolean(studio?.landingPage?.enabled),
      bookingPageSlug: studio?.landingPage?.slug ?? null,
      bookingPageVisits: studio ? (landingVisits.get(studio._id) ?? 0) : 0,
      bookingPageEnquiries: enquiries?.landing ?? 0,
      manualEnquiries: manualCounts?.count ?? 0,
      quotations: quoteCounts?.count ?? 0,
      projects: projectCounts?.count ?? 0,
      studioSessions: studioVisits?.count ?? 0,
      lastStudioActivityAt,
      subscriptionStatus: studio
        ? (subscriptionByStudio.get(studio._id)?.status ?? null)
        : null,
      lastActiveAt: latest(
        lastSignIn.get(base.userId),
        site.lastSeen.get(base.userId),
        lastStudioActivityAt,
      ),
    };

    const classified =
      user?.banned || staffIds.has(base.userId)
        ? {
            segment: "excluded" as const,
            reason: user?.banned ? "Account banned" : "Staff account",
          }
        : classify(prospect);
    return { ...prospect, ...classified };
  };

  return [
    ...photographers.map((p) =>
      build({
        key: p._id,
        photographerId: p._id,
        userId: p.userId,
        name:
          p.name?.trim() || userById.get(p.userId)?.name || "Untitled profile",
        slug: p.slug,
        city: p.locationCity,
        status: p.status ?? "draft",
        isPublished: p.isPublished,
        onboardingStep: p.onboardingStep,
        signedUpAt: p.createdAt,
      }),
    ),
    ...noProfileUsers.map((u) =>
      build({
        key: `user:${u._id}`,
        photographerId: null,
        userId: u._id,
        name: u.name?.trim() || "No name",
        slug: null,
        city: null,
        status: null,
        isPublished: false,
        onboardingStep: null,
        signedUpAt: u.createdAt,
      }),
    ),
  ];
}

const time = (date: Date | null) => date?.getTime() ?? 0;

/** Hottest first: enquiries, contact taps, Studio use, views, recency. */
export function sortSalesProspects(rows: SalesProspect[], sort: SalesSort) {
  const studioScore = (r: SalesProspect) =>
    r.manualEnquiries + r.quotations + r.projects + r.bookingPageEnquiries;
  const compare: Record<
    SalesSort,
    (a: SalesProspect, b: SalesProspect) => number
  > = {
    engaged: (a, b) =>
      b.p4uEnquiries - a.p4uEnquiries ||
      b.calls + b.emails + b.gated - (a.calls + a.emails + a.gated) ||
      studioScore(b) - studioScore(a) ||
      b.views - a.views ||
      time(b.lastActiveAt) - time(a.lastActiveAt),
    last_active: (a, b) => time(b.lastActiveAt) - time(a.lastActiveAt),
    views: (a, b) => b.views - a.views || b.visitors - a.visitors,
    newest: (a, b) => time(b.signedUpAt) - time(a.signedUpAt),
  };
  return [...rows].sort(compare[sort]);
}

export function filterSalesProspects(
  rows: SalesProspect[],
  { segment, q, city }: { segment: SalesSegment; q?: string; city?: string },
) {
  const needle = q?.trim().toLowerCase();
  const digits = needle?.replace(/\D/g, "");
  return rows.filter(
    (row) =>
      row.segment === segment &&
      (!city || row.city === city) &&
      (!needle ||
        row.name.toLowerCase().includes(needle) ||
        row.slug?.toLowerCase().includes(needle) ||
        row.email?.toLowerCase().includes(needle) ||
        (digits && digits.length >= 4 && row.phone?.includes(digits))),
  );
}

export function summariseSalesSegments(rows: SalesProspect[]) {
  const by = (segment: SalesSegment) =>
    rows.filter((row) => row.segment === segment);
  const warm = by("warm");
  const listed = by("listed");
  const cold = by("cold");
  const excluded = by("excluded");
  const withPhone = (list: SalesProspect[]) =>
    list.filter((row) => row.phone).length;

  return {
    warm: {
      total: warm.length,
      withPhone: withPhone(warm),
      withEnquiries: warm.filter((r) => r.p4uEnquiries > 0).length,
      usedStudio: warm.filter(
        (r) => r.openedStudio || r.studioSessions > 0 || r.quotations > 0,
      ).length,
    },
    listed: {
      total: listed.length,
      withPhone: withPhone(listed),
      approved: listed.filter((r) => r.status === "approved").length,
      pending: listed.filter((r) => r.status !== "approved").length,
    },
    cold: {
      total: cold.length,
      withPhone: withPhone(cold),
      drafts: cold.filter((r) => r.status === "draft").length,
      imported: cold.filter((r) => r.status === "pending_verification").length,
      noProfile: cold.filter((r) => r.photographerId === null).length,
    },
    excluded: {
      total: excluded.length,
      customers: excluded.filter((r) => r.reason.startsWith("Studio customer"))
        .length,
      rejected: excluded.filter((r) => r.status === "rejected").length,
    },
    cities: [
      ...new Set(rows.map((r) => r.city).filter(Boolean)),
    ].sort() as string[],
  };
}
