import type { NextRequest } from "next/server";
import { hasAdminPermission } from "@/lib/admin-permissions";
import {
  parseTrafficFilters,
  TRAFFIC_PRESET_LABELS,
  TRAFFIC_SEGMENT_KEYS,
  TRAFFIC_SEGMENT_LABELS,
} from "@/lib/traffic-filters";
import { getAuthSession } from "@/server/auth/session";
import {
  getTrafficAudience,
  getTrafficFunnel,
  getTrafficOverview,
  getTrafficSearch,
  getTrafficSpeed,
  type TrafficRow,
} from "@/server/services/admin-site-analytics";

/**
 * Website traffic for the dashboard's current filters as one CSV file, a
 * block per breakdown, for spreadsheets and investor decks. Aggregates only,
 * no visitor-level data.
 */
export async function GET(request: NextRequest) {
  const session = await getAuthSession({ headers: request.headers });
  if (
    !session?.user ||
    !hasAdminPermission(session.user.role, "analytics.view")
  ) {
    return new Response("Not found", { status: 404 });
  }

  const filters = parseTrafficFilters(
    Object.fromEntries(request.nextUrl.searchParams),
  );
  const [overview, audience, funnel, search, speed] = await Promise.all([
    getTrafficOverview(filters),
    getTrafficAudience(filters),
    getTrafficFunnel(filters),
    getTrafficSearch(filters),
    getTrafficSpeed(filters),
  ]);
  const t = overview.totals;

  const range =
    filters.preset === "custom"
      ? `${filters.from} to ${filters.to}`
      : TRAFFIC_PRESET_LABELS[filters.preset];
  const segment = TRAFFIC_SEGMENT_KEYS.filter((key) => filters.segment[key])
    .map((key) => `${TRAFFIC_SEGMENT_LABELS[key]}: ${filters.segment[key]}`)
    .join("; ");

  const lines: string[][] = [
    ["Photographers4U website traffic"],
    ["Range", range],
    ["Filters", segment || "None"],
    ["Exported", new Date().toISOString()],
    [],
    ["Summary", "This period", "Previous period"],
    ["Visitors", String(t.visitors), String(overview.previous.visitors)],
    ["Visits", String(t.sessions), String(overview.previous.sessions)],
    ["Page views", String(t.pageviews), String(overview.previous.pageviews)],
    [
      "Avg. time per visit (s)",
      String(t.avgEngagedSeconds),
      String(overview.previous.avgEngagedSeconds),
    ],
    [
      "Bounce rate",
      percent(t.bounceRate),
      percent(overview.previous.bounceRate),
    ],
    [
      "Visits that tapped Call/Email",
      percent(t.contactRate),
      percent(overview.previous.contactRate),
    ],
    ["Sign-ups", String(t.signedUp), String(overview.previous.signedUp)],
    ["Visits on a phone", percent(t.mobileShare), ""],
    ["Visits on iPhone or iPad", percent(t.iosShare), ""],
    [],
    ["Funnel", "Visits", "Share of all visits"],
    ...funnel.steps.map((step) => [
      step.label,
      String(step.value),
      percent(
        funnel.steps[0]?.value ? step.value / funnel.steps[0].value : null,
      ),
    ]),
  ];

  const sections: [string, string, TrafficRow[]][] = [
    ["Cities", "City", audience.cities],
    ["States and regions", "State", audience.regions],
    ["Localities (shared by visitors)", "Locality", audience.localities],
    ["Countries", "Country", audience.countries],
    ["Device types", "Type", audience.deviceTypes],
    ["Operating systems", "OS", audience.operatingSystems],
    ["Phone and tablet models", "Model", audience.models],
    ["Browsers", "Browser", audience.browsers],
    ["Channels", "Channel", audience.channels],
    ["Referring websites", "Website", audience.referrers],
    ["Campaigns", "Campaign", audience.campaigns],
  ];

  for (const [title, label, rows] of sections) {
    lines.push(
      [],
      [title],
      [
        label,
        "Detail",
        "Visitors",
        "Visits",
        "Page views",
        "Pages per visit",
        "Avg. time per visit (s)",
        "Bounce rate",
        "Searched",
        "Viewed a profile",
        "Tapped Call/Email",
        "Sign-ups",
        "Mobile share",
        "iPhone/iPad share",
      ],
      ...rows.map((row) => [
        row.label,
        row.detail ?? "",
        String(row.visitors),
        String(row.sessions),
        String(row.pageviews),
        row.pagesPerSession.toFixed(2),
        String(row.avgEngagedSeconds),
        percent(row.bounceRate),
        percent(row.searchRate),
        percent(row.profileRate),
        percent(row.contactRate),
        String(row.signups),
        percent(row.mobileShare),
        percent(row.iosShare),
      ]),
    );
  }

  lines.push(
    [],
    ["iOS / iPadOS versions"],
    ["Version", "Visits", "Share"],
    ...audience.app.iosVersions.map((row) => [
      row.version,
      String(row.sessions),
      percent(row.share),
    ]),
    [],
    ["Android versions"],
    ["Version", "Visits", "Share"],
    ...audience.app.androidVersions.map((row) => [
      row.version,
      String(row.sessions),
      percent(row.share),
    ]),
    [],
    ["Search demand by city"],
    [
      "City searched",
      "Searches",
      "No-result share",
      "Live photographers",
      "Searches per photographer",
    ],
    ...search.locations.map((row) => [
      row.label,
      String(row.searches),
      percent(row.searches > 0 ? row.zeroResults / row.searches : null),
      row.supply === null ? "" : String(row.supply),
      row.searchesPerPhotographer === null
        ? ""
        : row.searchesPerPhotographer.toFixed(1),
    ]),
    [],
    ["Search demand by speciality"],
    [
      "Speciality",
      "Searches",
      "No-result share",
      "Live photographers",
      "Searches per photographer",
    ],
    ...search.specialities.map((row) => [
      row.label,
      String(row.searches),
      percent(row.searches > 0 ? row.zeroResults / row.searches : null),
      String(row.supply),
      row.searchesPerPhotographer === null
        ? ""
        : row.searchesPerPhotographer.toFixed(1),
    ]),
    [],
    ["Speed (75th percentile)"],
    ["Metric", "Value"],
    ["LCP (ms)", num(speed.summary?.p75.lcp)],
    ["INP (ms)", num(speed.summary?.p75.inp)],
    ["CLS", num(speed.summary?.p75.cls, 3)],
    ["FCP (ms)", num(speed.summary?.p75.fcp)],
    ["TTFB (ms)", num(speed.summary?.p75.ttfb)],
    ["Page loads measured", String(speed.summary?.samples ?? 0)],
    [],
    ["Top pages"],
    [
      "Page",
      "Views",
      "Visitors",
      "Entrances",
      "Exit rate",
      "Avg. time on page (s)",
    ],
    ...audience.pages.map((page) => [
      page.path,
      String(page.views),
      String(page.visitors),
      String(page.entrances),
      percent(page.exitRate),
      page.avgEngagedSeconds === null ? "" : String(page.avgEngagedSeconds),
    ]),
  );

  const csv = lines.map((line) => line.map(csvCell).join(",")).join("\r\n");
  const date = new Date().toISOString().slice(0, 10);

  return new Response(`﻿${csv}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="p4u-traffic-${date}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}

function percent(value: number | null) {
  return value === null ? "" : `${(value * 100).toFixed(1)}%`;
}

function num(value: number | null | undefined, digits = 0) {
  return value === null || value === undefined ? "" : value.toFixed(digits);
}

/** Quotes a cell and defuses spreadsheet formulas (CSV injection). */
function csvCell(value: string) {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}
