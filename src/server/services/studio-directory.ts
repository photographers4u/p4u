import "server-only";

import {
  STUDIO_ACTIVE_DAYS,
  STUDIO_DIRECTORY_PAGE_SIZE,
  type StudioDirectoryFilters,
  type StudioUsageStatus,
} from "@/lib/studio-directory";
import {
  type StudioDirectoryRecord,
  studioDirectoryDal,
} from "@/server/db/dal/studio-directory";
import { cacheAdminMetrics } from "@/server/lib/admin-metrics-cache";

const DAY = 24 * 60 * 60 * 1000;

const getAllStudios = cacheAdminMetrics("studio-directory", () =>
  studioDirectoryDal.listAll(),
);

export type StudioDirectoryRow = StudioDirectoryRecord & {
  usage: StudioUsageStatus;
};

function usageOf(lastActiveAt: Date | null, now: number): StudioUsageStatus {
  if (!lastActiveAt) return "never";
  return now - lastActiveAt.getTime() <= STUDIO_ACTIVE_DAYS * DAY
    ? "active"
    : "dormant";
}

const timeOf = (date: Date | null) => date?.getTime() ?? 0;

/** The studio directory, filtered, sorted and paged. */
export async function getStudioDirectory(filters: StudioDirectoryFilters) {
  const now = Date.now();
  const all: StudioDirectoryRow[] = (await getAllStudios()).map((studio) => ({
    ...studio,
    usage: usageOf(studio.lastActiveAt, now),
  }));

  const query = filters.q.toLowerCase();
  const city = filters.city.toLowerCase();

  // Everything but the usage filter, so the status tabs show what each
  // would contain with the other filters applied.
  const matching = all.filter(
    (studio) =>
      (!query ||
        [
          studio.name,
          studio.owner.name,
          studio.owner.email,
          studio.owner.phone,
          studio.photographer?.name,
        ].some((value) => value?.toLowerCase().includes(query))) &&
      (filters.kind === "all" || studio.kind === filters.kind) &&
      (!city || studio.city?.trim().toLowerCase() === city) &&
      (filters.landing === "any" ||
        (filters.landing === "yes") === Boolean(studio.landingSlug)),
  );

  const usageCounts: Record<StudioUsageStatus | "all", number> = {
    all: matching.length,
    active: 0,
    dormant: 0,
    never: 0,
  };
  for (const studio of matching) usageCounts[studio.usage] += 1;

  const filtered =
    filters.status === "all"
      ? matching
      : matching.filter((studio) => studio.usage === filters.status);

  const sorted = [...filtered].sort((a, b) => {
    switch (filters.sort) {
      case "newest":
        return b.createdAt.getTime() - a.createdAt.getTime();
      case "projects":
        return (
          b.projects - a.projects ||
          timeOf(b.lastActiveAt) - timeOf(a.lastActiveAt)
        );
      case "enquiries":
        return (
          b.enquiries - a.enquiries ||
          timeOf(b.lastActiveAt) - timeOf(a.lastActiveAt)
        );
      case "revenue":
        return (
          b.revenue - a.revenue ||
          timeOf(b.lastActiveAt) - timeOf(a.lastActiveAt)
        );
      case "name":
        return a.name.localeCompare(b.name);
      default:
        return (
          timeOf(b.lastActiveAt) - timeOf(a.lastActiveAt) ||
          b.createdAt.getTime() - a.createdAt.getTime()
        );
    }
  });

  const totalPages = Math.max(
    1,
    Math.ceil(sorted.length / STUDIO_DIRECTORY_PAGE_SIZE),
  );
  const page = Math.min(filters.page, totalPages);
  const rows = sorted.slice(
    (page - 1) * STUDIO_DIRECTORY_PAGE_SIZE,
    page * STUDIO_DIRECTORY_PAGE_SIZE,
  );

  // Cities are typed freely ("pune", "Pune"); list each once, capitalised.
  const cityByKey = new Map<string, string>();
  for (const studio of all) {
    const name = studio.city?.trim();
    if (!name) continue;
    const key = name.toLowerCase();
    if (!cityByKey.has(key)) {
      cityByKey.set(key, name.charAt(0).toUpperCase() + name.slice(1));
    }
  }
  const cities = [...cityByKey.values()].sort((a, b) => a.localeCompare(b));

  return {
    rows,
    total: sorted.length,
    page,
    totalPages,
    usageCounts,
    cities,
    studiosTotal: all.length,
  };
}
