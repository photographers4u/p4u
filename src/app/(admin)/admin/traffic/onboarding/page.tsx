import { CircleCheck, CircleX, Hourglass, UserPlus } from "lucide-react";
import type { Metadata, Route } from "next";
import Link from "next/link";
import { StatTile } from "@/components/admin/dashboard/stat-tile";
import { formatCount, formatRate } from "@/components/admin/traffic/format";
import { TrafficCard } from "@/components/admin/traffic/traffic-card";
import type { SearchParamsRecord } from "@/lib/search-params";
import { parseTrafficFilters } from "@/lib/traffic-filters";
import { getOnboardingFunnel } from "@/server/services/admin-onboarding-funnel";

export const metadata: Metadata = { title: "Onboarding · Website traffic" };

const dateFormatter = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Asia/Kolkata",
});

export default async function TrafficOnboardingPage({
  searchParams,
}: {
  searchParams: Promise<SearchParamsRecord>;
}) {
  const data = await getOnboardingFunnel(
    parseTrafficFilters(await searchParams),
  );
  const rate = (value: number) =>
    formatRate(data.started > 0 ? value / data.started : null);

  return (
    <div className="space-y-6">
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile
          icon={UserPlus}
          label="Started"
          value={formatCount(data.started)}
          subtext={`${formatCount(data.joinVisitors)} visitors opened the join page`}
        />
        <StatTile
          icon={CircleCheck}
          label="Completed"
          value={formatCount(data.submitted)}
          subtext={`${rate(data.submitted)} of those who started · ${formatCount(data.approved)} approved`}
          tone="highlight"
        />
        <StatTile
          icon={Hourglass}
          label="In progress"
          value={formatCount(data.inProgress)}
          subtext={`Unfinished, active in the last ${data.abandonedAfterDays} days`}
        />
        <StatTile
          icon={CircleX}
          label="Abandoned"
          value={formatCount(data.abandoned)}
          subtext={`Unfinished, no activity for ${data.abandonedAfterDays} days`}
        />
      </section>

      <TrafficCard
        title="How far photographers get"
        description="Photographers who signed themselves up in this date range. Profiles added by staff or imported are left out, and only the date filter applies here."
      >
        {data.started === 0 ? (
          <p className="text-sm text-slate-500">
            No photographers signed up in this range
          </p>
        ) : (
          <ol className="space-y-3">
            {data.steps.map((step, index) => {
              const lost = (data.steps[index - 1]?.value ?? 0) - step.value;
              return (
                <li key={step.label} className="text-sm">
                  <div className="mb-1 flex justify-between gap-4">
                    <span className="font-medium">
                      <span className="mr-2 text-slate-400 tabular-nums">
                        {index + 1}
                      </span>
                      {step.label}
                    </span>
                    <span className="shrink-0 text-slate-600 tabular-nums">
                      {formatCount(step.value)} · {rate(step.value)}
                    </span>
                  </div>
                  <div className="h-6 overflow-hidden rounded-md bg-slate-100">
                    <div
                      className="h-full rounded-md bg-[var(--viz-blue)]"
                      style={{ width: `${(step.value / data.started) * 100}%` }}
                    />
                  </div>
                  {index > 0 && lost > 0 ? (
                    <p className="mt-1 text-xs text-[var(--viz-red)]">
                      {formatCount(lost)}{" "}
                      {step.label === "Approved"
                        ? "not approved yet"
                        : "stopped before this step"}
                    </p>
                  ) : null}
                </li>
              );
            })}
          </ol>
        )}
      </TrafficCard>

      <TrafficCard
        title="Didn't finish"
        description="Most recently active first. A call or message to these photographers is the quickest way to learn what stopped them."
      >
        {data.unfinished.length === 0 ? (
          <p className="text-sm text-slate-500">Nobody in this range</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                  <th className="pb-2 font-medium">Photographer</th>
                  <th className="pb-2 pl-3 font-medium">Stopped before</th>
                  <th className="pb-2 pl-3 font-medium">Started</th>
                  <th className="pb-2 pl-3 text-right font-medium">
                    Days inactive
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.unfinished.map((person) => (
                  <tr
                    key={person.id}
                    className="border-b border-slate-100 last:border-0"
                  >
                    <td className="py-2.5 font-medium">
                      {person.photographerId ? (
                        <Link
                          href={
                            `/admin/photographer/${person.photographerId}` as Route
                          }
                          className="hover:underline"
                        >
                          {person.name ?? "No name yet"}
                        </Link>
                      ) : (
                        (person.name ?? "No name yet")
                      )}
                    </td>
                    <td className="py-2.5 pl-3">{person.stoppedBefore}</td>
                    <td className="py-2.5 pl-3 text-slate-600">
                      {dateFormatter.format(new Date(person.startedAt))}
                    </td>
                    <td className="py-2.5 pl-3 text-right tabular-nums">
                      {formatCount(person.idleDays)}
                      {person.abandoned ? " · abandoned" : ""}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </TrafficCard>
    </div>
  );
}
