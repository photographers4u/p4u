import "server-only";

import type { AdminDashboardRange } from "@/lib/admin-dashboard-range";
import { STAFF_EDIT_ACTIONS } from "@/lib/staff-activity";
import { photographerDal } from "@/server/db/dal/photographer";
import {
  type StaffActivityRecord,
  staffActivityDal,
} from "@/server/db/dal/staff-activity";
import type { StaffActivityAction } from "@/server/db/schema";
import { resolveRangeWindow } from "@/server/services/admin-dashboard";
import { listAdminStaff } from "@/server/services/admin-staff";

const RECENT_LIMIT = 20;
const HISTORY_LIMIT = 200;

type StaffActor = { id: string; name: string; role?: string | null };
/** Pass `name` when it is at hand; otherwise it is looked up. */
type ActedOnPhotographer = { id: string; name?: string | null };

/**
 * Logs a staff action on a photographer. Call it after the action has
 * succeeded. Never throws: a failed log line must not fail the action the
 * staff member just took.
 */
export async function recordStaffActivity(
  actor: StaffActor,
  action: StaffActivityAction,
  photographer: ActedOnPhotographer,
) {
  try {
    const photographerName =
      photographer.name !== undefined
        ? photographer.name
        : ((await photographerDal.getById(photographer.id))?.name ?? null);

    await staffActivityDal.create({
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.role ?? null,
      action,
      photographerId: photographer.id,
      photographerName,
    });
  } catch (error) {
    console.error("Failed to record staff activity", {
      action,
      actorId: actor.id,
      error,
      photographerId: photographer.id,
    });
  }
}

export type StaffPerformanceRow = {
  id: string;
  name: string;
  email: string | null;
  role: string | null;
  /** No longer has an admin-panel role (or the account is gone). */
  isFormer: boolean;
  onboarded: number;
  liveNow: number;
  approved: number;
  rejected: number;
  onHold: number;
  featured: number;
  unfeatured: number;
  edits: number;
  total: number;
  lastActiveAt: Date | null;
};

function sumEdits(counts: Partial<Record<StaffActivityAction, number>>) {
  return STAFF_EDIT_ACTIONS.reduce(
    (sum, action) => sum + (counts[action] ?? 0),
    0,
  );
}

function addTo(
  counts: Map<string, Partial<Record<StaffActivityAction, number>>>,
  actorId: string,
  action: StaffActivityAction,
) {
  const entry = counts.get(actorId) ?? {};
  entry[action] = (entry[action] ?? 0) + 1;
  counts.set(actorId, entry);
}

function newestFirst(entries: StaffActivityRecord[], limit: number) {
  return entries
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .slice(0, limit);
}

/**
 * One row per staff member (active or former) for the selected range.
 * Counts combine the activity log with review decisions read from profiles
 * (see `listUnloggedReviewDecisions`), so history from before the log shows.
 */
export async function getStaffPerformance(range: AdminDashboardRange) {
  const { since } = resolveRangeWindow(range);

  const [staff, logged, outcomes, lastLogged, recentLogged, reviews] =
    await Promise.all([
      listAdminStaff(),
      staffActivityDal.countByActor({ since }),
      staffActivityDal.onboardingOutcomesByActor({ since }),
      staffActivityDal.lastActiveByActor(),
      staffActivityDal.listRecent({ limit: RECENT_LIMIT, since }),
      staffActivityDal.listUnloggedReviewDecisions(),
    ]);
  const reviewsInRange = reviews.filter((entry) => entry.createdAt >= since);

  const counts = new Map(
    logged.map((entry) => [entry.actorId, { ...entry.counts }]),
  );
  for (const review of reviewsInRange) {
    addTo(counts, review.actorId, review.action);
  }

  const lastActive = new Map(lastLogged);
  for (const review of reviews) {
    const current = lastActive.get(review.actorId);
    if (!current || review.createdAt > current) {
      lastActive.set(review.actorId, review.createdAt);
    }
  }

  const outcomesByActor = new Map(
    outcomes.map((entry) => [entry.actorId, entry]),
  );

  const people = new Map<
    string,
    Pick<StaffPerformanceRow, "id" | "name" | "email" | "role" | "isFormer">
  >();
  for (const member of staff) {
    people.set(member.id, {
      id: member.id,
      name: member.name,
      email: member.email,
      role: member.role,
      isFormer: false,
    });
  }
  // People who acted in range but have since lost staff access still count.
  for (const entry of [...logged, ...reviewsInRange]) {
    if (!people.has(entry.actorId)) {
      people.set(entry.actorId, {
        id: entry.actorId,
        name: entry.actorName,
        email: null,
        role: entry.actorRole,
        isFormer: true,
      });
    }
  }

  const rows: StaffPerformanceRow[] = [...people.values()].map((person) => {
    const actorCounts = counts.get(person.id) ?? {};
    const outcome = outcomesByActor.get(person.id);
    return {
      ...person,
      onboarded: actorCounts.photographer_created ?? 0,
      liveNow: outcome?.liveNow ?? 0,
      approved: actorCounts.photographer_approved ?? 0,
      rejected: actorCounts.photographer_rejected ?? 0,
      onHold: actorCounts.photographer_on_hold ?? 0,
      featured: actorCounts.photographer_featured ?? 0,
      unfeatured: actorCounts.photographer_unfeatured ?? 0,
      edits: sumEdits(actorCounts),
      total: Object.values(actorCounts).reduce((sum, n) => sum + (n ?? 0), 0),
      lastActiveAt: lastActive.get(person.id) ?? null,
    };
  });

  rows.sort(
    (a, b) =>
      b.total - a.total ||
      Number(a.isFormer) - Number(b.isFormer) ||
      a.name.localeCompare(b.name),
  );

  const totals = rows.reduce(
    (sum, row) => ({
      onboarded: sum.onboarded + row.onboarded,
      liveNow: sum.liveNow + row.liveNow,
      decisions: sum.decisions + row.approved + row.rejected + row.onHold,
      approved: sum.approved + row.approved,
      featured: sum.featured + row.featured,
      total: sum.total + row.total,
    }),
    {
      onboarded: 0,
      liveNow: 0,
      decisions: 0,
      approved: 0,
      featured: 0,
      total: 0,
    },
  );

  return {
    rows,
    totals,
    activeStaff: rows.filter((row) => row.total > 0).length,
    recent: newestFirst([...recentLogged, ...reviewsInRange], RECENT_LIMIT),
  };
}

/** Everything one staff member did, for their profile page. */
export async function getStaffMemberPerformance(
  staffId: string,
  range: AdminDashboardRange,
) {
  const [performance, logged, reviews] = await Promise.all([
    getStaffPerformance(range),
    staffActivityDal.listRecent({ actorId: staffId, limit: HISTORY_LIMIT }),
    staffActivityDal.listUnloggedReviewDecisions({ actorId: staffId }),
  ]);
  const activity = newestFirst([...logged, ...reviews], HISTORY_LIMIT);

  const row = performance.rows.find((entry) => entry.id === staffId);

  if (!row && activity.length === 0) {
    return null;
  }

  return {
    row: row ?? {
      id: staffId,
      name: activity[0]?.actorName ?? "Former staff member",
      email: null,
      role: activity[0]?.actorRole ?? null,
      isFormer: true,
      onboarded: 0,
      liveNow: 0,
      approved: 0,
      rejected: 0,
      onHold: 0,
      featured: 0,
      unfeatured: 0,
      edits: 0,
      total: 0,
      lastActiveAt: activity[0]?.createdAt ?? null,
    },
    activity,
  };
}

/** Who did what to one photographer, newest first. */
export async function getPhotographerStaffHistory(photographerId: string) {
  const [logged, reviews] = await Promise.all([
    staffActivityDal.listByPhotographer(photographerId),
    staffActivityDal.listUnloggedReviewDecisions({ photographerId }),
  ]);
  return newestFirst([...logged, ...reviews], HISTORY_LIMIT);
}
