"use client";

import * as Recharts from "recharts";
import {
  type ChartConfig,
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";

export type TrendSeries = {
  key: string;
  label: string;
  color: string;
};

// Buckets are UTC midnights; format in UTC so the label is the same day on the
// server and in every visitor's timezone.
const tickFormatter = new Intl.DateTimeFormat("en", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

const hourFormatter = new Intl.DateTimeFormat("en", {
  hour: "numeric",
  timeZone: "UTC",
});

/** Several counts over the same time buckets, drawn as lines. */
export function TrendChart({
  data,
  series,
  emptyText = "No activity in this range yet",
  granularity = "day",
}: {
  data: ({ date: string } & Record<string, number | string>)[];
  series: TrendSeries[];
  emptyText?: string;
  /** "hour" labels each bucket with its hour instead of its date. */
  granularity?: "day" | "hour";
}) {
  const formatter = granularity === "hour" ? hourFormatter : tickFormatter;
  const config: ChartConfig = Object.fromEntries(
    series.map((entry) => [
      entry.key,
      { label: entry.label, color: entry.color },
    ]),
  );

  if (data.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center text-sm text-slate-500">
        {emptyText}
      </div>
    );
  }

  return (
    <ChartContainer config={config} className="h-64 w-full">
      <Recharts.LineChart
        data={data}
        margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
      >
        <Recharts.CartesianGrid vertical={false} strokeDasharray="3 3" />
        <Recharts.XAxis
          dataKey="date"
          tickLine={false}
          axisLine={false}
          tickMargin={8}
          minTickGap={24}
          tickFormatter={(value: string) => formatter.format(new Date(value))}
        />
        <Recharts.YAxis
          tickLine={false}
          axisLine={false}
          tickMargin={8}
          width={36}
          allowDecimals={false}
        />
        <ChartTooltip
          cursor={false}
          content={
            <ChartTooltipContent
              labelFormatter={(value) =>
                formatter.format(new Date(String(value)))
              }
            />
          }
        />
        <ChartLegend content={<ChartLegendContent />} />
        {series.map((entry) => (
          <Recharts.Line
            key={entry.key}
            dataKey={entry.key}
            type="monotone"
            stroke={entry.color}
            strokeWidth={2}
            dot={false}
          />
        ))}
      </Recharts.LineChart>
    </ChartContainer>
  );
}
