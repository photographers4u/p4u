import { Info, TrendingDown, TrendingUp } from "lucide-react";
import type { TrafficFilters } from "@/lib/traffic-filters";
import { getTrafficInsights } from "@/server/services/admin-traffic-insights";
import { TrafficCard } from "./traffic-card";

const TONES = {
  good: { icon: TrendingUp, color: "var(--viz-green)" },
  bad: { icon: TrendingDown, color: "var(--viz-red)" },
  info: { icon: Info, color: "var(--viz-blue)" },
} as const;

/** Plain-language findings for the selected range (loads on its own). */
export async function TrafficInsights({
  filters,
}: {
  filters: TrafficFilters;
}) {
  const insights = await getTrafficInsights(filters);

  return (
    <TrafficCard
      title="Key insights"
      description="Worked out from every tab for the selected range and filters. Small groups (under 30 visits) are left out so they don't mislead."
    >
      <ul className="grid gap-3 md:grid-cols-2">
        {insights.map((insight) => {
          const tone = TONES[insight.tone];
          const Icon = tone.icon;
          return (
            <li
              key={insight.title}
              className="flex gap-3 rounded-lg border border-slate-200 p-3"
            >
              <span
                className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full"
                style={{
                  color: tone.color,
                  background: `color-mix(in oklab, ${tone.color} 14%, transparent)`,
                }}
              >
                <Icon className="size-4" aria-hidden />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-medium text-slate-950">
                  {insight.title}
                </p>
                <p className="mt-1 text-sm leading-relaxed text-slate-600">
                  {insight.detail}
                </p>
              </div>
            </li>
          );
        })}
      </ul>
    </TrafficCard>
  );
}

export function TrafficInsightsSkeleton() {
  return (
    <TrafficCard
      title="Key insights"
      description="Working out what stands out…"
    >
      <div className="grid gap-3 md:grid-cols-2">
        {[0, 1, 2, 3].map((index) => (
          <div
            key={index}
            className="h-20 animate-pulse rounded-lg bg-slate-100"
          />
        ))}
      </div>
    </TrafficCard>
  );
}
