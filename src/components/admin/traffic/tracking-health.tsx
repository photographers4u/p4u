import { TriangleAlert } from "lucide-react";
import type { TrafficFilters } from "@/lib/traffic-filters";
import { hasGeoDatabase } from "@/server/analytics/geo";
import { collections } from "@/server/db";
import { sessionMatch } from "@/server/db/dal/site-analytics-report";
import { loadTrafficScope } from "@/server/services/admin-site-analytics";
import { formatCount } from "./format";

const MIN_VISITS = 10;

/** Says when the numbers below are incomplete, and what was left out. */
export async function TrackingHealth({ filters }: { filters: TrafficFilters }) {
  const { scope } = await loadTrafficScope(filters);
  const [visits, located, recorded] = await Promise.all([
    collections.siteSession.countDocuments(sessionMatch(scope)),
    collections.siteSession.countDocuments(
      sessionMatch(scope, { "geo.city": { $type: "string" } }),
    ),
    collections.siteSession.countDocuments(
      sessionMatch({ ...scope, excludedVisitorIds: [] }),
    ),
  ]);

  const problems: string[] = [];
  if (!hasGeoDatabase()) {
    problems.push(
      "The location database is missing on this server, so new visits have no city. Rebuild and redeploy the site, or run “pnpm geoip:update”.",
    );
  } else if (visits >= MIN_VISITS && located / visits < 0.5) {
    problems.push(
      `${located === 0 ? "None" : `Only ${formatCount(located)}`} of the ${formatCount(visits)} visits in this range have a city, so the maps and city tables are incomplete.`,
    );
  }
  if (!process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN?.trim()) {
    problems.push(
      "PostHog isn't configured on this server. Set NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN before building.",
    );
  }

  const removed = recorded - visits;
  if (problems.length === 0 && removed === 0) return null;

  return (
    <div className="space-y-2 text-sm">
      {problems.map((problem) => (
        <p
          key={problem}
          className="flex gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-900"
        >
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          {problem}
        </p>
      ))}
      {removed > 0 ? (
        <p className="text-slate-500">
          {formatCount(removed)} visits by staff or automated browsers are left
          out of these numbers.
        </p>
      ) : null}
    </div>
  );
}
