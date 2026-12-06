import { CheckCircle2, Circle, TrendingUp } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import type { RankingTips as RankingTipsData } from "@/server/services/photographer-ranking";

function Bar({ value }: { value: number }) {
  return (
    <span className="block h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
      <span
        className={cn(
          "block h-full rounded-full",
          value >= 0.75
            ? "bg-emerald-500"
            : value >= 0.4
              ? "bg-amber-400"
              : "bg-red-400",
        )}
        style={{ width: `${Math.round(value * 100)}%` }}
      />
    </span>
  );
}

/** "How to rank higher": what moves a profile up in Recommended search. */
export function RankingTips({ tips }: { tips: RankingTipsData }) {
  const missing = tips.checks.filter((check) => !check.done);
  const rows = [
    {
      label: "Complete profile",
      value: tips.parts.profile,
      hint: missing.length
        ? `${missing.length} thing${missing.length === 1 ? "" : "s"} missing`
        : "All done",
      href: "/studio/profile",
    },
    {
      label: "Client reviews",
      value: tips.parts.rating,
      hint: tips.ratingCount
        ? `${tips.ratingCount} review${tips.ratingCount === 1 ? "" : "s"}. More good reviews help most.`
        : "Ask finished clients for a review",
      href: "/studio/reviews",
    },
    {
      label: "Replying to enquiries",
      value: tips.parts.responsiveness,
      hint:
        tips.answered === null
          ? "No P4U enquiries yet"
          : `${Math.round(tips.answered * 100)}% answered within 2 days`,
      href: "/studio/enquiries",
    },
    {
      label: "Recent activity",
      value: tips.parts.activity,
      hint:
        tips.parts.activity >= 1
          ? "Active this month"
          : "Update your portfolio or use Studio",
      href: "/studio/profile/portfolio",
    },
  ];

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 font-semibold text-slate-950">
            <TrendingUp className="size-4 text-primary" />
            How to rank higher in search
          </h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Clients see “Recommended” photographers first. This is what puts you
            there. Scores update every night.
          </p>
        </div>
        <p className="text-right">
          <span className="text-3xl font-semibold tabular-nums text-slate-950">
            {Math.round(tips.score)}
          </span>
          <span className="text-sm text-muted-foreground">/100</span>
        </p>
      </div>

      <ul className="mt-5 grid gap-4 sm:grid-cols-2">
        {rows.map((row) => (
          <li key={row.label} className="space-y-1.5">
            <div className="flex items-center justify-between text-sm">
              <Link href={row.href} className="font-medium hover:underline">
                {row.label}
              </Link>
              <span className="text-xs tabular-nums text-muted-foreground">
                {Math.round(row.value * 100)}%
              </span>
            </div>
            <Bar value={row.value} />
            <p className="text-xs text-muted-foreground">{row.hint}</p>
          </li>
        ))}
      </ul>

      {missing.length > 0 && (
        <div className="mt-5 border-t border-slate-100 pt-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Finish your profile
          </p>
          <ul className="mt-2 grid gap-1.5 text-sm sm:grid-cols-2">
            {tips.checks.map((check) => (
              <li key={check.key} className="flex items-center gap-2">
                {check.done ? (
                  <CheckCircle2 className="size-4 text-emerald-500" />
                ) : (
                  <Circle className="size-4 text-slate-300" />
                )}
                <span className={check.done ? "text-slate-500" : ""}>
                  {check.label}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
