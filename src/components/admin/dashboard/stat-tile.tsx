import { ArrowDownRight, ArrowUpRight, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

type StatTileProps = {
  icon: LucideIcon;
  label: string;
  value: string;
  subtext?: string;
  tone?: "default" | "highlight";
  /** Shows the change against the previous period of the same length. */
  change?: { current: number; previous: number };
};

function ChangeBadge({
  current,
  previous,
  isHighlight,
}: {
  current: number;
  previous: number;
  isHighlight: boolean;
}) {
  if (previous === 0 && current === 0) {
    return null;
  }

  const isNew = previous === 0;
  const ratio = isNew ? 0 : (current - previous) / previous;
  const isUp = isNew || ratio > 0;
  const isFlat = !isNew && Math.abs(ratio) < 0.005;
  const Icon = isUp ? ArrowUpRight : ArrowDownRight;
  const label = isNew
    ? "New"
    : isFlat
      ? "0%"
      : `${Math.abs(ratio * 100).toFixed(Math.abs(ratio) < 0.1 ? 1 : 0)}%`;

  return (
    <span
      className={cn(
        "inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-xs font-medium tabular-nums",
        isFlat
          ? isHighlight
            ? "bg-white/10 text-white/80"
            : "bg-slate-100 text-slate-600"
          : isUp
            ? "bg-emerald-50 text-emerald-700"
            : "bg-rose-50 text-rose-700",
      )}
      title="Change vs. the previous period of the same length"
    >
      {isFlat ? null : <Icon className="size-3" aria-hidden />}
      {label}
    </span>
  );
}

export function StatTile({
  icon: Icon,
  label,
  value,
  subtext,
  tone = "default",
  change,
}: StatTileProps) {
  const isHighlight = tone === "highlight";

  return (
    <div
      className={cn(
        "rounded-lg border p-5",
        isHighlight
          ? "border-slate-950/10 bg-slate-950 text-white"
          : "border-slate-200 bg-white text-slate-950",
      )}
    >
      <div className="flex items-center gap-2.5">
        <div
          className={cn(
            "flex size-9 shrink-0 items-center justify-center rounded-lg",
            isHighlight
              ? "bg-white/10 text-white"
              : "bg-slate-50 text-slate-700 ring-1 ring-black/5",
          )}
        >
          <Icon className="size-4.5" />
        </div>
        <p
          className={cn(
            "text-sm font-medium",
            isHighlight ? "text-white/80" : "text-slate-500",
          )}
        >
          {label}
        </p>
      </div>

      <div className="mt-4 flex flex-wrap items-baseline gap-2">
        <p className="text-3xl font-semibold tracking-tight">{value}</p>
        {change ? (
          <ChangeBadge
            current={change.current}
            previous={change.previous}
            isHighlight={isHighlight}
          />
        ) : null}
      </div>

      {subtext ? (
        <p
          className={cn(
            "mt-1 text-xs",
            isHighlight ? "text-white/70" : "text-slate-500",
          )}
        >
          {subtext}
        </p>
      ) : null}
    </div>
  );
}
