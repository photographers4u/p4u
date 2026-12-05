import { cn } from "@/lib/utils";
import type {
  TrafficFunnel,
  TrafficRetention,
  TrafficSpeed,
  VitalRating,
} from "@/server/services/admin-site-analytics";
import { formatChange, formatCount, formatRate, formatVital } from "./format";

// ---------------------------------------------------------------------------
// Day x hour heatmap
// ---------------------------------------------------------------------------

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** When people visit: a week-by-hour grid in India time. */
export function WeekHourHeatmap({
  grid,
}: {
  grid: { day: number; hour: number; sessions: number }[];
}) {
  const cells = new Map(
    grid.map((cell) => [`${cell.day}-${cell.hour}`, cell.sessions]),
  );
  const max = Math.max(...grid.map((cell) => cell.sessions), 1);
  const busiest = grid.reduce(
    (best, cell) => (cell.sessions > (best?.sessions ?? 0) ? cell : best),
    null as (typeof grid)[number] | null,
  );

  return (
    <div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] border-separate border-spacing-[3px] text-[10px]">
          <thead>
            <tr>
              <th />
              {Array.from({ length: 24 }, (_, hour) => (
                <th
                  // biome-ignore lint/suspicious/noArrayIndexKey: fixed hours
                  key={hour}
                  className="font-normal text-slate-400"
                >
                  {hour % 3 === 0 ? hour : ""}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {DAYS.map((label, index) => (
              <tr key={label}>
                <th className="pr-1 text-right font-normal text-slate-500">
                  {label}
                </th>
                {Array.from({ length: 24 }, (_, hour) => {
                  const sessions = cells.get(`${index + 1}-${hour}`) ?? 0;
                  return (
                    <td
                      // biome-ignore lint/suspicious/noArrayIndexKey: fixed hours
                      key={hour}
                      title={`${label} ${hour}:00–${hour + 1}:00 · ${sessions} visits`}
                      className="h-5 rounded-[3px]"
                      style={{
                        background:
                          sessions === 0
                            ? "var(--muted)"
                            : `color-mix(in oklab, var(--viz-blue) ${Math.round(15 + (sessions / max) * 85)}%, transparent)`,
                      }}
                    />
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-slate-500">
        India time.{" "}
        {busiest
          ? `Busiest: ${DAYS[busiest.day - 1]} around ${busiest.hour}:00.`
          : "No visits yet."}
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Funnel
// ---------------------------------------------------------------------------

export function FunnelChart({ funnel }: { funnel: TrafficFunnel }) {
  const top = funnel.steps[0]?.value ?? 0;

  return (
    <ol className="space-y-3">
      {funnel.steps.map((step, index) => {
        const previousStep = funnel.steps[index - 1];
        const fromPrevious =
          previousStep && previousStep.value > 0
            ? step.value / previousStep.value
            : null;
        const ofAll = top > 0 ? step.value / top : 0;
        const before = funnel.previousSteps[index]?.value ?? 0;
        const change = formatChange(step.value, before);

        return (
          <li key={step.key}>
            <div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-4 text-sm">
              <span className="font-medium text-slate-900">
                <span className="mr-2 text-slate-400 tabular-nums">
                  {index + 1}
                </span>
                {step.label}
              </span>
              <span className="text-slate-600 tabular-nums">
                <strong className="font-semibold text-slate-950">
                  {formatCount(step.value)}
                </strong>
                <span className="ml-2 text-xs">
                  {formatRate(ofAll)} of visits
                </span>
                {change ? (
                  <span className="ml-2 text-xs text-slate-400">
                    {change} vs previous
                  </span>
                ) : null}
              </span>
            </div>
            <div className="h-7 overflow-hidden rounded-md bg-slate-100">
              <div
                className="flex h-full items-center rounded-md bg-[var(--viz-blue)] px-2 text-xs font-medium text-white"
                style={{
                  width: `${Math.max(ofAll * 100, step.value > 0 ? 2 : 0)}%`,
                }}
              />
            </div>
            {fromPrevious !== null ? (
              <p className="mt-1 text-xs text-slate-500">
                {formatRate(fromPrevious)} continued from the step before ·{" "}
                <span className="text-[var(--viz-red)]">
                  {formatCount(
                    Math.max(0, (previousStep?.value ?? 0) - step.value),
                  )}{" "}
                  dropped off
                </span>
              </p>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

// ---------------------------------------------------------------------------
// Retention
// ---------------------------------------------------------------------------

const weekFormatter = new Intl.DateTimeFormat("en", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

export function CohortTable({ retention }: { retention: TrafficRetention }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[720px] border-separate border-spacing-[3px] text-xs">
        <thead>
          <tr className="text-slate-500">
            <th className="pb-1 text-left font-medium">First visit week</th>
            <th className="pb-1 text-right font-medium">New visitors</th>
            {Array.from({ length: retention.weeks }, (_, offset) => (
              <th
                // biome-ignore lint/suspicious/noArrayIndexKey: fixed week offsets
                key={offset}
                className="pb-1 text-center font-medium"
              >
                {offset === 0 ? "Week 0" : `+${offset}`}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {retention.rows.map((row) => (
            <tr key={row.weekStart}>
              <td className="pr-2 whitespace-nowrap text-slate-700">
                {weekFormatter.format(new Date(row.weekStart))}
              </td>
              <td className="pr-2 text-right font-medium tabular-nums">
                {formatCount(row.size)}
              </td>
              {Array.from({ length: retention.weeks }, (_, offset) => {
                const value = row.retention[offset];
                if (value === undefined) {
                  // biome-ignore lint/suspicious/noArrayIndexKey: fixed week offsets
                  return <td key={offset} />;
                }
                const isFirst = offset === 0;
                return (
                  <td
                    // biome-ignore lint/suspicious/noArrayIndexKey: fixed week offsets
                    key={offset}
                    className={cn(
                      "h-8 rounded text-center tabular-nums",
                      isFirst ? "text-slate-500" : "text-slate-900",
                    )}
                    style={{
                      background:
                        isFirst || value === null || row.size === 0
                          ? "var(--muted)"
                          : `color-mix(in oklab, var(--viz-green) ${Math.round(8 + Math.min(value * 2, 1) * 72)}%, transparent)`,
                    }}
                  >
                    {row.size === 0
                      ? "—"
                      : isFirst
                        ? "100%"
                        : formatRate(value)}
                  </td>
                );
              })}
            </tr>
          ))}
          <tr className="font-medium">
            <td className="pt-2 pr-2 text-slate-700">Average</td>
            <td />
            {retention.averages.map((value, offset) => (
              <td
                // biome-ignore lint/suspicious/noArrayIndexKey: fixed week offsets
                key={offset}
                className="pt-2 text-center tabular-nums"
              >
                {offset === 0 ? "100%" : formatRate(value)}
              </td>
            ))}
          </tr>
        </tbody>
      </table>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Speed
// ---------------------------------------------------------------------------

export const VITAL_INFO = {
  lcp: {
    label: "Largest Contentful Paint",
    short: "LCP",
    help: "How long until the main content shows. Good: under 2.5 s.",
  },
  inp: {
    label: "Interaction to Next Paint",
    short: "INP",
    help: "How quickly the page reacts to taps and clicks. Good: under 200 ms.",
  },
  cls: {
    label: "Cumulative Layout Shift",
    short: "CLS",
    help: "How much the page jumps around while loading. Good: under 0.1.",
  },
  fcp: {
    label: "First Contentful Paint",
    short: "FCP",
    help: "How long until anything shows. Good: under 1.8 s.",
  },
  ttfb: {
    label: "Time to First Byte",
    short: "TTFB",
    help: "How long the server takes to start responding. Good: under 0.8 s.",
  },
} as const;

export const RATING_STYLES: Record<
  VitalRating,
  { label: string; color: string }
> = {
  good: { label: "Good", color: "var(--viz-green)" },
  "needs-improvement": { label: "Needs work", color: "var(--viz-orange)" },
  poor: { label: "Poor", color: "var(--viz-red)" },
};

export function RatingDot({ rating }: { rating: VitalRating | null }) {
  if (!rating) return null;
  return (
    <span
      className="inline-block size-2 rounded-full"
      style={{ background: RATING_STYLES[rating].color }}
      title={RATING_STYLES[rating].label}
    />
  );
}

/** Share of page loads rated good / needs improvement / poor. */
export function RatingBar({
  distribution,
}: {
  distribution: NonNullable<TrafficSpeed["summary"]>["distribution"]["lcp"];
}) {
  if (distribution.count === 0) {
    return <p className="text-xs text-slate-400">No samples yet</p>;
  }
  const parts: [VitalRating, number][] = [
    ["good", distribution.good],
    ["needs-improvement", distribution.needsImprovement],
    ["poor", distribution.poor],
  ];
  return (
    <div>
      <div className="flex h-2 overflow-hidden rounded-full bg-slate-100">
        {parts.map(([rating, value]) => (
          <span
            key={rating}
            style={{
              width: `${value * 100}%`,
              background: RATING_STYLES[rating].color,
            }}
          />
        ))}
      </div>
      <p className="mt-1.5 flex flex-wrap gap-x-3 text-[11px] text-slate-500">
        {parts.map(([rating, value]) => (
          <span key={rating}>
            {RATING_STYLES[rating].label} {formatRate(value)}
          </span>
        ))}
      </p>
    </div>
  );
}

export { formatVital };
