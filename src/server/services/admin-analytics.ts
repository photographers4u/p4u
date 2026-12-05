import "server-only";

import type { AdminDashboardRange } from "@/lib/admin-dashboard-range";
import {
  type AnalyticsWindow,
  adminAnalyticsDal,
} from "@/server/db/dal/admin-analytics";
import type { DashboardTimeBucket } from "@/server/db/helpers/date-bucket";
import { resolveOffsetPagination } from "@/server/db/helpers/paginate";
import { cacheAdminMetrics } from "@/server/lib/admin-metrics-cache";

const MS_PER_DAY = 24 * 60 * 60 * 1000;

const RANGE_DAYS: Record<AdminDashboardRange, number> = {
  "1m": 30,
  "3m": 90,
  "6m": 182,
  "1y": 365,
};

const TOP_LIMIT = 10;
const CITY_LIMIT = 8;
export const ADMIN_USERS_PAGE_SIZE = 25;
const ACTIVE_USER_DAYS = 7;

/**
 * The selected range plus the equal-length window right before it, so every
 * headline number can show its change against the previous period.
 */
export function resolveAnalyticsWindows(range: AdminDashboardRange): {
  current: AnalyticsWindow;
  previous: AnalyticsWindow;
  bucket: DashboardTimeBucket;
  days: number;
} {
  const days = RANGE_DAYS[range];
  const until = new Date();
  const since = new Date(until.getTime() - days * MS_PER_DAY);
  const previousSince = new Date(since.getTime() - days * MS_PER_DAY);

  return {
    current: { since, until },
    previous: { since: previousSince, until: since },
    bucket: days > 90 ? "week" : "day",
    days,
  };
}

export type Delta = { current: number; previous: number };

function delta(current: number, previous: number): Delta {
  return { current, previous };
}

async function loadAdminEngagementOverview(range: AdminDashboardRange) {
  const { current, previous, bucket } = resolveAnalyticsWindows(range);

  const [
    totals,
    previousTotals,
    visitors,
    series,
    bookmarks,
    previousBookmarks,
  ] = await Promise.all([
    adminAnalyticsDal.getEventTotals(current),
    adminAnalyticsDal.getEventTotals(previous),
    adminAnalyticsDal.getUniqueVisitorCounts(current),
    adminAnalyticsDal.getEventSeries(current, bucket),
    adminAnalyticsDal.countBookmarks(current),
    adminAnalyticsDal.countBookmarks(previous),
  ]);

  const [topByViews, topByContacts, cities, unseenLive] = await Promise.all([
    adminAnalyticsDal.getTopPhotographers(current, "views", TOP_LIMIT),
    adminAnalyticsDal.getTopPhotographers(current, "contacts", TOP_LIMIT),
    adminAnalyticsDal.getContactsByCity(current, CITY_LIMIT),
    adminAnalyticsDal.getUnseenLivePhotographerCount(current),
  ]);

  const contacts = totals.contactCalls + totals.contactEmails;
  const previousContacts =
    previousTotals.contactCalls + previousTotals.contactEmails;

  const gated = totals.gatedCalls + totals.gatedEmails;
  const previousGated = previousTotals.gatedCalls + previousTotals.gatedEmails;

  return {
    range,
    views: delta(totals.views, previousTotals.views),
    gatedAttempts: delta(gated, previousGated),
    gatedCalls: totals.gatedCalls,
    gatedEmails: totals.gatedEmails,
    contacts: delta(contacts, previousContacts),
    bookmarks: delta(bookmarks, previousBookmarks),
    contactCalls: totals.contactCalls,
    contactEmails: totals.contactEmails,
    conversionRate: totals.views > 0 ? contacts / totals.views : null,
    previousConversionRate:
      previousTotals.views > 0 ? previousContacts / previousTotals.views : null,
    ...visitors,
    series: series.map((point) => ({
      date: point.bucket.toISOString(),
      views: point.views,
      contacts: point.contacts,
      gated: point.gated,
    })),
    topByViews,
    topByContacts,
    cities,
    unseenLive,
  };
}

export type AdminEngagementOverview = Awaited<
  ReturnType<typeof getAdminEngagementOverview>
>;

async function loadAdminStudioOverview(range: AdminDashboardRange) {
  const { current, previous, bucket } = resolveAnalyticsWindows(range);

  const [studios, activeIds, previousActiveIds, enquiries, previousEnquiries] =
    await Promise.all([
      adminAnalyticsDal.getStudioCounts(current),
      adminAnalyticsDal.getActiveStudioIds(current),
      adminAnalyticsDal.getActiveStudioIds(previous),
      adminAnalyticsDal.getEnquiryBreakdown(current),
      adminAnalyticsDal.getEnquiryBreakdown(previous),
    ]);

  const [
    projects,
    previousProjects,
    payments,
    previousPayments,
    quotations,
    landingVisits,
  ] = await Promise.all([
    adminAnalyticsDal.getProjectStats(current),
    adminAnalyticsDal.getProjectStats(previous),
    adminAnalyticsDal.getPaymentsReceived(current),
    adminAnalyticsDal.getPaymentsReceived(previous),
    adminAnalyticsDal.getQuotationStats(current),
    adminAnalyticsDal.getLandingVisits(current),
  ]);

  const [series, leaderboard] = await Promise.all([
    adminAnalyticsDal.getStudioSeries(current, bucket),
    adminAnalyticsDal.getStudioLeaderboard(current, TOP_LIMIT),
  ]);

  const landingEnquiries =
    enquiries.byChannel.find((row) => row.key === "landing_page")?.count ?? 0;
  const bookedEnquiries =
    enquiries.byStatus.find((row) => row.key === "booked")?.count ?? 0;

  return {
    range,
    studios,
    activeStudios: delta(activeIds.length, previousActiveIds.length),
    enquiries: delta(enquiries.total, previousEnquiries.total),
    projects: delta(projects.created, previousProjects.created),
    bookedValue: delta(projects.bookedValue, previousProjects.bookedValue),
    payments: delta(payments, previousPayments),
    contractsAccepted: projects.contractsAccepted,
    enquiryStatus: enquiries.byStatus,
    enquiryChannels: enquiries.byChannel,
    enquirySources: enquiries.bySource,
    projectTypes: projects.byType,
    quotations,
    landingVisits,
    landingEnquiries,
    landingConversion:
      landingVisits > 0 ? landingEnquiries / landingVisits : null,
    enquiryWinRate:
      enquiries.total > 0 ? bookedEnquiries / enquiries.total : null,
    series: series.map((point) => ({
      date: point.bucket.toISOString(),
      enquiries: point.enquiries,
      projects: point.projects,
    })),
    leaderboard,
  };
}

export type AdminStudioOverview = Awaited<
  ReturnType<typeof getAdminStudioOverview>
>;

export async function getAdminUserDirectory({
  query,
  role,
  page,
}: {
  query: string;
  role: string;
  page: number;
}) {
  const activeSince = new Date(Date.now() - ACTIVE_USER_DAYS * MS_PER_DAY);
  const stats = await adminAnalyticsDal.getUserDirectoryStats(activeSince);

  // Count first so an out-of-range page clamps to the last one.
  const total = await adminAnalyticsDal.countUsers({ query, role });
  const pagination = resolveOffsetPagination({
    page,
    limit: ADMIN_USERS_PAGE_SIZE,
    total,
  });
  const users = await adminAnalyticsDal.listUsers({
    query,
    role,
    offset: pagination.offset,
    limit: ADMIN_USERS_PAGE_SIZE,
  });
  const activity = await adminAnalyticsDal.getUserActivity(
    users.map((user) => user._id),
  );

  return {
    stats,
    activeUserDays: ACTIVE_USER_DAYS,
    total,
    page: pagination.page,
    totalPages: pagination.totalPages,
    pageSize: ADMIN_USERS_PAGE_SIZE,
    rows: users.map((user) => ({
      id: user._id,
      name: user.name,
      email: user.email,
      emailVerified: user.emailVerified,
      phoneNumber: user.phoneNumber ?? null,
      phoneVerified: user.phoneNumberVerified === true,
      role: user.role ?? "user",
      banned: user.banned === true,
      createdAt: user.createdAt,
      lastActive: activity.lastActive.get(user._id) ?? null,
      bookmarks: activity.bookmarks.get(user._id) ?? 0,
      contacts: activity.contacts.get(user._id) ?? 0,
      photographer: activity.photographers.get(user._id) ?? null,
      studio: activity.studios.get(user._id) ?? null,
    })),
  };
}

/** Cached for a few minutes; staff actions clear it (admin-metrics-cache). */
export const getAdminEngagementOverview = cacheAdminMetrics(
  "engagement-overview",
  loadAdminEngagementOverview,
);

/** Cached for a few minutes; staff actions clear it (admin-metrics-cache). */
export const getAdminStudioOverview = cacheAdminMetrics(
  "studio-overview",
  loadAdminStudioOverview,
);
