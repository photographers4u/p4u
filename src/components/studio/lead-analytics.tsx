import { BarChart3, Eye, Inbox, IndianRupee, Target } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import {
  enquiryChannelLabels,
  enquirySourceLabels,
  formatDay,
  formatInr,
} from "@/lib/studio";
import { cn } from "@/lib/utils";
import type {
  AnalyticsRange,
  getLeadAnalytics,
} from "@/server/services/studio-leads";
import {
  EmptyState,
  StatCard,
  StudioCard,
  StudioCardHeader,
  TableShell,
  Td,
  Th,
} from "./studio-ui";

type Analytics = Awaited<ReturnType<typeof getLeadAnalytics>>;

const rangeLabels: Record<AnalyticsRange, string> = {
  "30": "30 days",
  "90": "90 days",
  "365": "12 months",
  all: "All time",
};

function rate(part: number, whole: number) {
  return whole ? `${Math.round((part / whole) * 1000) / 10}%` : "—";
}

export function LeadAnalytics({
  data,
  range,
}: {
  data: Analytics;
  range: AnalyticsRange;
}) {
  const { totals } = data;
  const maxDay = Math.max(1, ...data.trend.map((d) => d.enquiries + d.visits));
  const hasData = totals.enquiries > 0 || totals.visits > 0;

  return (
    <div className="space-y-6">
      <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
        {(Object.keys(rangeLabels) as AnalyticsRange[]).map((value) => (
          <Link
            key={value}
            href={`/studio/enquiries?tab=analytics&range=${value}` as Route}
            scroll={false}
            className={cn(
              "rounded-md px-3 py-1.5 text-sm transition-colors",
              range === value
                ? "bg-slate-950 text-white"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {rangeLabels[value]}
          </Link>
        ))}
      </div>

      {!hasData ? (
        <EmptyState
          className="rounded-xl border border-dashed border-slate-300 bg-white"
          icon={BarChart3}
          title="No enquiries yet"
          description="Share your landing page links and P4U profile. Visits, enquiries and bookings by source show up here."
          action={
            <Link
              href="/studio/enquiries?tab=landing"
              className="text-sm font-medium text-primary hover:underline"
            >
              Get your tracked links →
            </Link>
          }
        />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              icon={Eye}
              label="Landing page visits"
              value={totals.visits}
              tone="primary"
            />
            <StatCard
              icon={Inbox}
              label="Enquiries"
              value={totals.enquiries}
              hint={`${totals.landingEnquiries} from your landing page`}
            />
            <StatCard
              icon={Target}
              label="Page conversion"
              value={totals.conversion === null ? "—" : `${totals.conversion}%`}
              hint="Landing visits that became enquiries"
              tone="warning"
            />
            <StatCard
              icon={IndianRupee}
              label="Booked from leads"
              value={formatInr(totals.value, true)}
              hint={`${totals.booked} booked · ${rate(totals.booked, totals.enquiries)} of enquiries`}
              tone="success"
            />
          </div>

          <StudioCard>
            <StudioCardHeader
              title="Daily activity"
              subtitle={`Last ${data.trend.length} days · visits and enquiries`}
            />
            <div className="px-5 pt-6 pb-5">
              <div className="flex h-36 items-end gap-1">
                {data.trend.map((day) => (
                  <div
                    key={day.day}
                    className="group relative flex h-full flex-1 flex-col justify-end"
                    title={`${formatDay(day.day, "short")}: ${day.visits} visits, ${day.enquiries} enquiries`}
                  >
                    <div
                      className="w-full rounded-t-sm bg-primary/20"
                      style={{ height: `${(day.visits / maxDay) * 100}%` }}
                    />
                    <div
                      className="w-full rounded-t-sm bg-primary"
                      style={{ height: `${(day.enquiries / maxDay) * 100}%` }}
                    />
                  </div>
                ))}
              </div>
              <div className="mt-2 flex justify-between text-[11px] text-muted-foreground">
                <span>{formatDay(data.trend[0]?.day, "short")}</span>
                <span className="flex gap-4">
                  <span className="flex items-center gap-1.5">
                    <span className="size-2 rounded-sm bg-primary/20" />
                    Visits
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="size-2 rounded-sm bg-primary" />
                    Enquiries
                  </span>
                </span>
                <span>{formatDay(data.trend.at(-1)?.day, "short")}</span>
              </div>
            </div>
          </StudioCard>

          <div>
            <h2 className="mb-3 font-semibold">Where leads come from</h2>
            <TableShell>
              <thead>
                <tr>
                  <Th>Source</Th>
                  <Th className="text-right">Visits</Th>
                  <Th className="text-right">Enquiries</Th>
                  <Th className="text-right">Conversion</Th>
                  <Th className="text-right">Booked</Th>
                  <Th className="text-right">Booked value</Th>
                </tr>
              </thead>
              <tbody>
                {data.bySource.map((row) => (
                  <tr key={row.source} className="hover:bg-slate-50/60">
                    <Td className="font-medium">
                      <Link
                        href={`/studio/enquiries?source=${row.source}` as Route}
                        className="hover:text-primary"
                      >
                        {enquirySourceLabels[row.source]}
                      </Link>
                    </Td>
                    <Td className="text-right tabular-nums">
                      {row.visits || "—"}
                    </Td>
                    <Td className="text-right tabular-nums">{row.enquiries}</Td>
                    <Td className="text-right tabular-nums text-muted-foreground">
                      {row.visits ? rate(row.enquiries, row.visits) : "—"}
                    </Td>
                    <Td className="text-right tabular-nums">{row.booked}</Td>
                    <Td className="text-right font-medium tabular-nums">
                      {formatInr(row.value)}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </TableShell>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <StudioCard>
              <StudioCardHeader
                title="By channel"
                subtitle="How the enquiry reached you"
              />
              <ul className="space-y-3 p-5">
                {data.byChannel.map((row) => (
                  <li key={row.channel}>
                    <div className="flex justify-between text-sm">
                      <span>{enquiryChannelLabels[row.channel]}</span>
                      <span className="tabular-nums text-muted-foreground">
                        {row.enquiries} · {row.booked} booked
                      </span>
                    </div>
                    <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full bg-primary"
                        style={{
                          width: `${(row.enquiries / totals.enquiries) * 100}%`,
                        }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            </StudioCard>

            <StudioCard>
              <StudioCardHeader
                title="Campaigns"
                subtitle="Custom links and ad tags"
              />
              {data.byCampaign.length === 0 ? (
                <p className="px-5 py-6 text-sm text-muted-foreground">
                  Create a custom campaign link on the Landing page tab to
                  compare offers, reels or ads side by side.
                </p>
              ) : (
                <ul className="divide-y divide-slate-100 px-5 pt-2 pb-3">
                  {data.byCampaign.map((row) => (
                    <li
                      key={row.campaign}
                      className="flex items-center justify-between gap-3 py-2.5 text-sm"
                    >
                      <span className="min-w-0">
                        <span className="block truncate font-medium">
                          {row.campaign}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {enquirySourceLabels[row.source]}
                        </span>
                      </span>
                      <span className="shrink-0 text-right text-xs tabular-nums text-muted-foreground">
                        {row.visits} visits · {row.enquiries} enquiries
                        <br />
                        {row.booked} booked · {formatInr(row.value)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </StudioCard>
          </div>
        </>
      )}
    </div>
  );
}
