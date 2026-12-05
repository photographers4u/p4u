import "server-only";

import type { TrafficFilters } from "@/lib/traffic-filters";
import { getPhotographerLeaderboard } from "@/server/services/admin-photographer-engagement";
import {
  getTrafficAudience,
  getTrafficFunnel,
  getTrafficOverview,
  getTrafficRetention,
  getTrafficSearch,
  getTrafficSpeed,
  type TrafficRow,
} from "@/server/services/admin-site-analytics";

export type Insight = {
  tone: "good" | "bad" | "info";
  title: string;
  detail: string;
};

/** Ignore segments too small to say anything about. */
const MIN_SEGMENT = 30;
const MIN_TOTAL = 50;

const pct = (value: number | null, digits = 0) =>
  value === null ? "—" : `${(value * 100).toFixed(digits)}%`;
const count = (value: number) => new Intl.NumberFormat("en-IN").format(value);
const DAYS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];

function bestAndWorst(
  rows: TrafficRow[],
  pick: (row: TrafficRow) => number | null,
) {
  const eligible = rows.filter(
    (row) =>
      row.sessions >= MIN_SEGMENT &&
      pick(row) !== null &&
      row.label !== "Unknown",
  );
  if (eligible.length < 2) return null;
  const sorted = [...eligible].sort((a, b) => (pick(b) ?? 0) - (pick(a) ?? 0));
  return { best: sorted[0], worst: sorted[sorted.length - 1] };
}

/**
 * Plain-language findings across the whole dashboard for the selected range
 * and segment: what's growing, where the site converts, what's broken.
 */
export async function getTrafficInsights(
  filters: TrafficFilters,
): Promise<Insight[]> {
  const [overview, audience, funnel, search, speed, retention, photographers] =
    await Promise.all([
      getTrafficOverview(filters),
      getTrafficAudience(filters),
      getTrafficFunnel(filters),
      getTrafficSearch(filters),
      getTrafficSpeed(filters),
      getTrafficRetention(filters),
      getPhotographerLeaderboard(filters, {
        sort: "views",
        query: "",
        limit: 3,
      }),
    ]);

  const insights: Insight[] = [];
  const t = overview.totals;
  const p = overview.previous;

  if (t.sessions < MIN_TOTAL) {
    return [
      {
        tone: "info",
        title: "Not enough traffic yet for reliable insights",
        detail: `${count(t.sessions)} visits in this range. Insights appear once there are at least ${MIN_TOTAL}; try a longer date range.`,
      },
    ];
  }

  // Growth
  if (p.sessions > 0) {
    const growth = (t.sessions - p.sessions) / p.sessions;
    insights.push({
      tone: growth >= 0 ? "good" : "bad",
      title: `Visits ${growth >= 0 ? "up" : "down"} ${pct(Math.abs(growth))} on the previous period`,
      detail: `${count(t.sessions)} visits from ${count(t.visitors)} visitors (previously ${count(p.sessions)}). ${pct(t.visitors ? t.newVisitors / t.visitors : null)} were new to the site.`,
    });
  }

  // Cities
  const cities = bestAndWorst(audience.cities, (row) => row.contactRate);
  if (cities?.best && cities.worst && cities.best !== cities.worst) {
    insights.push({
      tone: "good",
      title: `${cities.best.label} converts best: ${pct(cities.best.contactRate, 1)} of visits tap Call or Email`,
      detail: `Site average is ${pct(t.contactRate, 1)}. ${cities.worst.label} is lowest at ${pct(cities.worst.contactRate, 1)} across ${count(cities.worst.sessions)} visits, with ${pct(cities.worst.bounceRate)} leaving after one page.`,
    });
  }

  // Devices
  const phone = audience.deviceTypes.find(
    (row) => row.filter?.value === "mobile",
  );
  const computer = audience.deviceTypes.find(
    (row) => row.filter?.value === "desktop",
  );
  if (
    phone &&
    computer &&
    phone.sessions >= MIN_SEGMENT &&
    computer.sessions >= MIN_SEGMENT &&
    phone.bounceRate !== null &&
    computer.bounceRate !== null
  ) {
    const gap = phone.bounceRate - computer.bounceRate;
    if (Math.abs(gap) >= 0.05) {
      insights.push({
        tone: gap > 0 ? "bad" : "good",
        title: `Phone visitors bounce ${gap > 0 ? "more" : "less"} than computer visitors (${pct(phone.bounceRate)} vs ${pct(computer.bounceRate)})`,
        detail: `${pct(t.mobileShare)} of visits are on a phone. Contact rate: ${pct(phone.contactRate, 1)} on phones, ${pct(computer.contactRate, 1)} on computers.`,
      });
    }
  }

  // Sources
  const sources = bestAndWorst(audience.channels, (row) => row.contactRate);
  const biggest = [...audience.channels].sort(
    (a, b) => b.sessions - a.sessions,
  )[0];
  if (sources?.best && biggest) {
    insights.push({
      tone: "info",
      title: `${biggest.label} bring the most visits (${pct(biggest.sessions / t.sessions)}); ${sources.best.label} convert best`,
      detail: `${sources.best.label}: ${pct(sources.best.contactRate, 1)} of visits tap Call or Email. ${sources.worst && sources.worst !== sources.best ? `${sources.worst.label}: ${pct(sources.worst.contactRate, 1)}.` : ""}`,
    });
  }

  // Global
  const abroad = overview.countries.filter(
    (row) => row.filter?.value !== "IN" && row.label !== "Unknown",
  );
  if (overview.world.internationalShare !== null && abroad.length > 0) {
    insights.push({
      tone: "info",
      title: `${pct(overview.world.internationalShare, 1)} of visits come from outside India`,
      detail: `From ${count(overview.world.countryCount)} countries, led by ${abroad
        .slice(0, 3)
        .map((row) => `${row.label} (${count(row.sessions)})`)
        .join(", ")}. International visitors tap Call or Email ${pct(
        abroad.reduce(
          (sum, row) => sum + (row.contactRate ?? 0) * row.sessions,
          0,
        ) /
          Math.max(
            1,
            abroad.reduce((sum, row) => sum + row.sessions, 0),
          ),
        1,
      )} of the time.`,
    });
  }

  // Mobile app
  if (audience.app.handheldSessions >= MIN_SEGMENT) {
    const iosShare = audience.app.iosSessions / audience.app.handheldSessions;
    const modernIos = audience.app.iosVersions
      .filter((row) => {
        const major = Number.parseInt(row.version.replace(/\D+/, ""), 10);
        return Number.isFinite(major) && major >= 17;
      })
      .reduce((sum, row) => sum + row.share, 0);
    insights.push({
      tone: "info",
      title: `iPhone and iPad make up ${pct(iosShare)} of phone and tablet visits`,
      detail: `Android is ${pct(audience.app.androidSessions / audience.app.handheldSessions)}. ${audience.app.iosSessions ? `${pct(modernIos)} of Apple visitors are on iOS 17 or newer, so an iOS app supporting 17+ would reach almost all of them.` : ""}`,
    });
  }

  // Funnel
  const steps = funnel.steps;
  let worstDrop: { from: string; to: string; rate: number } | null = null;
  for (let index = 1; index < steps.length; index++) {
    const before = steps[index - 1];
    const step = steps[index];
    if (!before || !step || before.value < MIN_SEGMENT) continue;
    const rate = step.value / before.value;
    if (!worstDrop || rate < worstDrop.rate) {
      worstDrop = { from: before.label, to: step.label, rate };
    }
  }
  if (worstDrop) {
    insights.push({
      tone: "bad",
      title: `Biggest drop-off: only ${pct(worstDrop.rate)} go from "${worstDrop.from.toLowerCase()}" to "${worstDrop.to.toLowerCase()}"`,
      detail:
        funnel.gatedSessions > 0
          ? `${count(funnel.gatedSessions)} visits tapped Call or Email but weren't signed in and were asked to sign in first. Letting people enquire without an account could recover some of them.`
          : "See the Funnel tab for this step by city, device and source.",
    });
  }

  // Unmet demand
  const unmet = search.locations
    .filter((row) => row.key && row.searches >= 10)
    .map((row) => ({ ...row, zeroShare: row.zeroResults / row.searches }))
    .sort((a, b) => b.zeroResults - a.zeroResults)[0];
  if (unmet && unmet.zeroResults > 0) {
    insights.push({
      tone: "bad",
      title: `Unmet demand in ${unmet.label}: ${pct(unmet.zeroShare)} of searches there find no photographers`,
      detail: `${count(unmet.searches)} searches for ${unmet.label}, ${count(unmet.zeroResults)} with no results, against ${unmet.supply ?? 0} live photographers. Recruiting there would turn these into enquiries.`,
    });
  }

  // Speed
  const slowNetwork = speed.byConnection
    .filter((row) => row.samples >= 20 && row.lcp !== null)
    .sort((a, b) => (b.lcp ?? 0) - (a.lcp ?? 0))[0];
  if (speed.summary?.p75.lcp && slowNetwork?.lcp && slowNetwork.lcp > 2500) {
    insights.push({
      tone: slowNetwork.lcp > 4000 ? "bad" : "info",
      title: `Pages take ${(slowNetwork.lcp / 1000).toFixed(1)} s to show on ${slowNetwork.label} connections`,
      detail: `Across all visitors, 3 in 4 page loads show the main content within ${(speed.summary.p75.lcp / 1000).toFixed(1)} s (good is under 2.5 s). Lighter images on the home and profile pages would help slow networks most.`,
    });
  }

  // Retention
  const nextWeek = retention.averages[1];
  if (nextWeek !== null && nextWeek !== undefined) {
    insights.push({
      tone: nextWeek >= 0.15 ? "good" : "info",
      title: `${pct(nextWeek, 1)} of new visitors come back the following week`,
      detail: `After four weeks, ${pct(retention.averages[4] ?? null, 1)} are still visiting. Couples planning a shoot return while comparing photographers, so saved profiles and reminders help.`,
    });
  }

  // Peak time
  const peak = overview.grid.reduce(
    (best, cell) => (cell.sessions > (best?.sessions ?? 0) ? cell : best),
    null as (typeof overview.grid)[number] | null,
  );
  if (peak) {
    insights.push({
      tone: "info",
      title: `Busiest time: ${DAYS[peak.day - 1]} around ${peak.hour}:00`,
      detail:
        "India time. Good moments for social posts, campaigns and photographer reminders to reply quickly.",
    });
  }

  // Photographers
  const top = photographers.rows[0];
  if (photographers.totals.publishedCount > 0) {
    insights.push({
      tone: photographers.totals.publishedWithoutViews > 0 ? "bad" : "good",
      title: `${count(photographers.totals.publishedWithoutViews)} of ${count(photographers.totals.publishedCount)} live profiles got no views`,
      detail: `${top && top.views > 0 ? `Most viewed: ${top.name} (${count(top.views)} views, ${count(top.p4uEnquiries)} P4U enquiries). ` : ""}Featuring unseen profiles or improving their photos spreads demand more evenly.`,
    });
  }

  return insights;
}
