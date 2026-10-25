export type DashboardTimeBucket = "day" | "week";

export type DashboardSeriesPoint = {
  bucket: Date;
  count: number;
};

/**
 * `date_trunc('day' | 'week', <field>)` as an aggregation expression. Matches
 * Postgres semantics: UTC (the database session time zone) and ISO weeks
 * starting on Monday. Returns a real Date, like the old `mapWith` conversion.
 */
export function dateTruncExpression(
  bucket: DashboardTimeBucket,
  field: string,
) {
  return {
    $dateTrunc: {
      date: `$${field}`,
      unit: bucket,
      timezone: "UTC",
      ...(bucket === "week" ? { startOfWeek: "monday" } : {}),
    },
  };
}

/**
 * Pipeline tail for a time series: `select <bucket>, count(*) ... group by
 * bucket order by bucket`.
 */
export function seriesStages(bucket: DashboardTimeBucket, field: string) {
  return [
    {
      $group: {
        _id: dateTruncExpression(bucket, field),
        count: { $sum: 1 },
      },
    },
    { $sort: { _id: 1 } },
    { $project: { _id: 0, bucket: "$_id", count: 1 } },
  ];
}
