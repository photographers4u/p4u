import type { DonutChartSlice } from "@/components/admin/dashboard/donut-chart";
import {
  CATEGORICAL_PALETTE,
  OTHER_BUCKET_COLOR,
} from "@/lib/admin-dashboard-colors";
import type { TrafficRow } from "@/server/services/admin-site-analytics";

/** Top slices in fixed palette order, the rest folded into "Other". */
export function toSlices(rows: TrafficRow[]): DonutChartSlice[] {
  const top = rows.slice(0, CATEGORICAL_PALETTE.length);
  const other = rows
    .slice(CATEGORICAL_PALETTE.length)
    .reduce((sum, row) => sum + row.sessions, 0);
  const slices: DonutChartSlice[] = top.map((row, index) => ({
    key: row.label,
    label: row.label,
    value: row.sessions,
    color: CATEGORICAL_PALETTE[index] ?? OTHER_BUCKET_COLOR,
  }));
  if (other > 0) {
    slices.push({
      key: "other",
      label: "Other",
      value: other,
      color: OTHER_BUCKET_COLOR,
    });
  }
  return slices;
}
