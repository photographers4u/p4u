"use client";

import { type ReactNode, useState } from "react";
import { formatCount, formatRate } from "./format";

export type MapRegion = {
  id: string;
  name: string;
  d: string;
  sessions: number;
  visitors: number;
  contactRate: number | null;
};

export type MapPoint = {
  id: string;
  label: string;
  detail: string | null;
  x: number;
  y: number;
  sessions: number;
  visitors: number;
};

type Hovered =
  | ({ kind: "region" } & MapRegion)
  | ({ kind: "point" } & MapPoint);

/**
 * Visits on a map: areas (states or countries) shaded by visits in one hue,
 * and cities as bubbles sized by visits. Hover shows the numbers.
 */
export function ChoroplethMap({
  width,
  height,
  regions,
  points,
  regionNoun,
  ariaLabel,
  emptyText,
  attribution,
  strokeWidth = 1.2,
  maxBubble = 26,
  listRegions = false,
}: {
  width: number;
  height: number;
  regions: MapRegion[];
  points: MapPoint[];
  /** "states" or "countries", for the layer switch. */
  regionNoun: string;
  ariaLabel: string;
  emptyText: string;
  attribution: ReactNode;
  strokeWidth?: number;
  maxBubble?: number;
  /** Side list shows top areas instead of top cities. */
  listRegions?: boolean;
}) {
  const [hovered, setHovered] = useState<Hovered | null>(null);
  const [layer, setLayer] = useState<"both" | "regions" | "points">("both");

  const maxRegion = Math.max(...regions.map((region) => region.sessions), 1);
  const maxPoint = Math.max(...points.map((point) => point.sessions), 1);
  const sortedPoints = [...points].sort((a, b) => b.sessions - a.sessions);
  const sortedRegions = regions
    .filter((region) => region.sessions > 0)
    .sort((a, b) => b.sessions - a.sessions);
  const hasData = regions.some((region) => region.sessions > 0);
  const regionsLabel = regionNoun[0]?.toUpperCase() + regionNoun.slice(1);

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_260px]">
      <div className="relative">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="mx-auto h-auto w-full"
          role="img"
          aria-label={ariaLabel}
          onPointerOver={(event) => {
            const target = event.target as SVGElement;
            const region = target.dataset.region;
            const point = target.dataset.point;
            if (region !== undefined) {
              const row = regions[Number(region)];
              if (row) setHovered({ kind: "region", ...row });
            } else if (point !== undefined) {
              const row = sortedPoints[Number(point)];
              if (row) setHovered({ kind: "point", ...row });
            }
          }}
          onPointerLeave={() => setHovered(null)}
        >
          {regions.map((region, index) => {
            const showFill = layer !== "points" && region.sessions > 0;
            const intensity = Math.sqrt(region.sessions / maxRegion);
            return (
              <path
                key={region.id}
                d={region.d}
                data-region={index}
                fill={showFill ? "var(--viz-blue)" : "var(--muted)"}
                fillOpacity={showFill ? 0.14 + intensity * 0.76 : 1}
                stroke="var(--background)"
                strokeWidth={strokeWidth}
                strokeLinejoin="round"
              >
                <title>{`${region.name}: ${formatCount(region.sessions)} visits`}</title>
              </path>
            );
          })}

          {layer !== "regions"
            ? sortedPoints.map((point, index) => (
                <circle
                  key={point.id}
                  data-point={index}
                  cx={point.x}
                  cy={point.y}
                  r={
                    maxBubble * 0.2 +
                    Math.sqrt(point.sessions / maxPoint) * maxBubble
                  }
                  fill="var(--viz-orange)"
                  fillOpacity={0.55}
                  stroke="var(--background)"
                  strokeWidth={strokeWidth}
                >
                  <title>{`${point.label}: ${formatCount(point.sessions)} visits`}</title>
                </circle>
              ))
            : null}
        </svg>

        {!hasData ? (
          <div className="absolute inset-0 flex items-center justify-center">
            <p className="rounded-md bg-white/90 px-3 py-2 text-sm text-slate-500 shadow-sm">
              {emptyText}
            </p>
          </div>
        ) : null}
      </div>

      <div className="flex flex-col gap-4">
        <div className="inline-flex w-fit rounded-md border border-slate-200 p-0.5 text-xs">
          {(["both", "regions", "points"] as const).map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={layer === option}
              onClick={() => setLayer(option)}
              className={
                layer === option
                  ? "rounded bg-slate-900 px-2.5 py-1 font-medium text-white"
                  : "rounded px-2.5 py-1 text-slate-600 hover:text-slate-900"
              }
            >
              {option === "both"
                ? `${regionsLabel} + cities`
                : option === "regions"
                  ? regionsLabel
                  : "Cities"}
            </button>
          ))}
        </div>

        <div className="min-h-[104px] rounded-lg border border-slate-200 p-3 text-sm">
          {hovered ? (
            <>
              <p className="font-semibold text-slate-950">
                {hovered.kind === "region" ? hovered.name : hovered.label}
              </p>
              {hovered.kind === "point" && hovered.detail ? (
                <p className="text-xs text-slate-500">{hovered.detail}</p>
              ) : null}
              <dl className="mt-2 grid grid-cols-2 gap-y-1 text-xs">
                <dt className="text-slate-500">Visits</dt>
                <dd className="text-right font-medium tabular-nums">
                  {formatCount(hovered.sessions)}
                </dd>
                <dt className="text-slate-500">Visitors</dt>
                <dd className="text-right font-medium tabular-nums">
                  {formatCount(hovered.visitors)}
                </dd>
                {hovered.kind === "region" ? (
                  <>
                    <dt className="text-slate-500">Contact rate</dt>
                    <dd className="text-right font-medium tabular-nums">
                      {formatRate(hovered.contactRate)}
                    </dd>
                  </>
                ) : null}
              </dl>
            </>
          ) : (
            <p className="text-xs text-slate-500">
              Hover over the map to see its numbers.
            </p>
          )}
        </div>

        <div>
          <p className="mb-2 text-xs font-medium text-slate-500">
            {listRegions ? `Top ${regionNoun}` : "Top cities"}
          </p>
          <ol className="space-y-1.5 text-sm">
            {(listRegions
              ? sortedRegions.map((region) => ({
                  id: region.id,
                  label: region.name,
                  sessions: region.sessions,
                }))
              : sortedPoints
            )
              .slice(0, 6)
              .map((row, index) => (
                <li key={row.id} className="flex justify-between gap-2">
                  <span className="truncate">
                    <span className="mr-1.5 text-slate-400 tabular-nums">
                      {index + 1}
                    </span>
                    {row.label}
                  </span>
                  <span className="text-slate-600 tabular-nums">
                    {formatCount(row.sessions)}
                  </span>
                </li>
              ))}
          </ol>
          {(listRegions ? sortedRegions : sortedPoints).length === 0 ? (
            <p className="text-xs text-slate-500">Nothing yet</p>
          ) : null}
        </div>

        <div className="mt-auto space-y-1 text-[11px] text-slate-400">
          <div className="flex items-center gap-2">
            <span className="h-2 w-16 rounded-full bg-gradient-to-r from-[color-mix(in_oklab,var(--viz-blue)_15%,transparent)] to-[var(--viz-blue)]" />
            <span>Fewer → more visits</span>
          </div>
          {/* Own wrapper: server-passed JSX as an unkeyed array sibling trips React's key check. */}
          <div className="space-y-1">{attribution}</div>
        </div>
      </div>
    </div>
  );
}
