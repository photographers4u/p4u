import type { Route } from "next";
import Link from "next/link";
import {
  type TrafficFilters,
  trafficFiltersQuery,
} from "@/lib/traffic-filters";
import type { TrafficRow } from "@/server/services/admin-site-analytics";
import {
  formatCount,
  formatDecimal,
  formatDuration,
  formatRate,
} from "./format";

export type TrafficColumn = {
  label: string;
  value: (row: TrafficRow) => string;
  hint?: string;
  muted?: boolean;
};

export const VISIT_COLUMNS: TrafficColumn[] = [
  { label: "Visitors", value: (row) => formatCount(row.visitors) },
  { label: "Visits", value: (row) => formatCount(row.sessions) },
  {
    label: "Pages / visit",
    value: (row) => formatDecimal(row.pagesPerSession),
  },
  {
    label: "Avg. time",
    value: (row) => formatDuration(row.avgEngagedSeconds),
    hint: "Time the site was on screen, per visit",
  },
  {
    label: "Bounce",
    value: (row) => formatRate(row.bounceRate),
    hint: "Visits that left after one page",
  },
  {
    label: "Contact rate",
    value: (row) => formatRate(row.contactRate),
    hint: "Visits that tapped Call or Email",
  },
  { label: "Mobile", value: (row) => formatRate(row.mobileShare), muted: true },
  {
    label: "iPhone/iPad",
    value: (row) => formatRate(row.iosShare),
    muted: true,
  },
];

export const SHORT_COLUMNS: TrafficColumn[] = [
  { label: "Visitors", value: (row) => formatCount(row.visitors) },
  { label: "Visits", value: (row) => formatCount(row.sessions) },
  {
    label: "Avg. time",
    value: (row) => formatDuration(row.avgEngagedSeconds),
  },
  { label: "Bounce", value: (row) => formatRate(row.bounceRate) },
  {
    label: "Contact rate",
    value: (row) => formatRate(row.contactRate),
    hint: "Visits that tapped Call or Email",
  },
];

export const FUNNEL_COLUMNS: TrafficColumn[] = [
  { label: "Visits", value: (row) => formatCount(row.sessions) },
  {
    label: "Searched",
    value: (row) => formatRate(row.searchRate),
    hint: "Visits that searched or filtered photographers",
  },
  {
    label: "Viewed profile",
    value: (row) => formatRate(row.profileRate),
    hint: "Visits that opened a photographer profile",
  },
  {
    label: "Tapped contact",
    value: (row) => formatRate(row.contactRate),
    hint: "Visits that tapped Call or Email",
  },
  { label: "Sign-ups", value: (row) => formatCount(row.signups) },
];

/**
 * A breakdown table. Rows with a segment filter link to the same tab
 * filtered by that row, so any table drills down into the whole dashboard.
 */
export function TrafficTable({
  rows,
  firstColumn,
  columns,
  filters,
  basePath,
  emptyText = "No visits in this range yet",
  showShareBar = true,
}: {
  rows: TrafficRow[];
  firstColumn: string;
  columns: TrafficColumn[];
  filters: TrafficFilters;
  basePath: string;
  emptyText?: string;
  showShareBar?: boolean;
}) {
  if (rows.length === 0) {
    return <p className="text-sm text-slate-500">{emptyText}</p>;
  }

  const max = Math.max(...rows.map((row) => row.sessions), 1);

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[560px] text-sm">
        <thead>
          <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
            <th className="pb-2 font-medium">{firstColumn}</th>
            {columns.map((column) => (
              <th
                key={column.label}
                title={column.hint}
                className="pb-2 pl-3 text-right font-medium whitespace-nowrap"
              >
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const canFilter =
              row.filter &&
              filters.segment[row.filter.key] !== row.filter.value;
            const href =
              canFilter && row.filter
                ? `${basePath}${trafficFiltersQuery(filters, {
                    segment: {
                      ...filters.segment,
                      [row.filter.key]: row.filter.value,
                    },
                  })}`
                : null;

            return (
              <tr
                key={`${row.label}-${row.detail ?? ""}`}
                className="border-b border-slate-100 last:border-0"
              >
                <td className="relative py-2.5 pr-3">
                  {showShareBar ? (
                    <span
                      aria-hidden
                      className="absolute inset-y-1.5 left-0 rounded bg-slate-100"
                      style={{ width: `${(row.sessions / max) * 100}%` }}
                    />
                  ) : null}
                  <span className="relative pl-2">
                    {href ? (
                      <Link
                        href={href as Route}
                        scroll={false}
                        className="font-medium hover:underline"
                        title={`Filter the dashboard to ${row.label}`}
                      >
                        {row.label}
                      </Link>
                    ) : (
                      <span className="font-medium">{row.label}</span>
                    )}
                    {row.detail ? (
                      <span className="ml-2 text-xs text-slate-500">
                        {row.detail}
                      </span>
                    ) : null}
                  </span>
                </td>
                {columns.map((column) => (
                  <td
                    key={column.label}
                    className={
                      column.muted
                        ? "py-2.5 pl-3 text-right text-slate-500 tabular-nums"
                        : "py-2.5 pl-3 text-right text-slate-800 tabular-nums"
                    }
                  >
                    {column.value(row)}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
