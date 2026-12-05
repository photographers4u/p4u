import {
  ArrowUpRight,
  Building2,
  CalendarCheck,
  ExternalLink,
  Inbox,
  Phone,
  Search,
  Users,
  X,
} from "lucide-react";
import type { Route } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { StatTile } from "@/components/admin/dashboard/stat-tile";
import { EmptyState } from "@/components/admin/ui/empty-state";
import { PageHeader } from "@/components/admin/ui/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  formatCount,
  formatInr,
  formatLastActive,
} from "@/lib/admin-analytics-format";
import {
  getPhotographerStatusViewModel,
  getProfileInitials,
} from "@/lib/photographer-presentation";
import type { SearchParamsRecord } from "@/lib/search-params";
import {
  buildStudioDirectoryHref,
  parseStudioDirectoryFilters,
  STUDIO_ACTIVE_DAYS,
  STUDIO_DIRECTORY_SORTS,
  STUDIO_SORT_LABELS,
  STUDIO_USAGE_LABELS,
  STUDIO_USAGE_STATUSES,
  type StudioUsageStatus,
} from "@/lib/studio-directory";
import { cn } from "@/lib/utils";
import { getAdminAuthSession } from "@/server/auth/session";
import { getStudioDirectory } from "@/server/services/studio-directory";
import type { PhotographerWorkflowStatus } from "@/zod/schema/photographer";

const joinedFormatter = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Asia/Kolkata",
});

const USAGE_STYLES: Record<StudioUsageStatus, string> = {
  active: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
  dormant: "bg-amber-50 text-amber-700 ring-amber-600/20",
  never: "bg-slate-100 text-slate-600 ring-slate-500/20",
};

type StudiosPageProps = {
  searchParams: Promise<SearchParamsRecord>;
};

export default async function StudiosPage({ searchParams }: StudiosPageProps) {
  await getAdminAuthSession({
    headers: await headers(),
    permission: "photographer.view",
  });

  const filters = parseStudioDirectoryFilters(await searchParams);
  const data = await getStudioDirectory(filters);
  const now = Date.now();
  const hasFilters =
    Boolean(filters.q || filters.city) ||
    filters.kind !== "all" ||
    filters.landing !== "any";

  return (
    <div className="space-y-6">
      <PageHeader
        title="Studios"
        description={`Photographers who opened a P4U Studio workspace. Active means they recorded an enquiry, project, payment, task or quotation in the last ${STUDIO_ACTIVE_DAYS} days.`}
        actions={
          <Button asChild variant="outline">
            <Link href={"/admin/studio" as Route}>Studio analytics</Link>
          </Button>
        }
      />

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile
          icon={Building2}
          label="Studios opened"
          value={formatCount(data.studiosTotal)}
          subtext="Every P4U Studio workspace"
        />
        <StatTile
          icon={CalendarCheck}
          label={`Active (${STUDIO_ACTIVE_DAYS} days)`}
          value={formatCount(data.usageCounts.active)}
          subtext={hasFilters ? "Matching your filters" : "Using it right now"}
        />
        <StatTile
          icon={Inbox}
          label="Dormant"
          value={formatCount(data.usageCounts.dormant)}
          subtext="Used it before, quiet lately"
        />
        <StatTile
          icon={Users}
          label="Never used"
          value={formatCount(data.usageCounts.never)}
          subtext="Opened a studio, recorded nothing"
        />
      </section>

      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <nav
          aria-label="Usage"
          className="flex flex-wrap gap-1 border-b border-slate-200 px-3 pt-2"
        >
          {(["all", ...STUDIO_USAGE_STATUSES] as const).map((status) => {
            const isActive = filters.status === status;
            return (
              <Link
                key={status}
                href={buildStudioDirectoryHref(filters, { status }) as Route}
                className={cn(
                  "-mb-px flex items-center gap-2 border-b-2 px-3 py-2 text-sm font-medium transition-colors",
                  isActive
                    ? "border-slate-950 text-slate-950"
                    : "border-transparent text-slate-500 hover:text-slate-950",
                )}
              >
                {status === "all" ? "All" : STUDIO_USAGE_LABELS[status]}
                <span
                  className={cn(
                    "rounded-full px-2 py-0.5 text-xs tabular-nums",
                    isActive
                      ? "bg-slate-950 text-white"
                      : "bg-slate-100 text-slate-600",
                  )}
                >
                  {data.usageCounts[status]}
                </span>
              </Link>
            );
          })}
        </nav>

        <form
          action="/admin/studios"
          className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-50 px-4 py-3"
        >
          {filters.status !== "all" ? (
            <input type="hidden" name="status" value={filters.status} />
          ) : null}
          <label className="flex h-9 min-w-56 flex-1 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-sm sm:flex-none">
            <Search className="size-4 text-slate-400" />
            <input
              name="q"
              defaultValue={filters.q}
              placeholder="Studio, owner, email or phone"
              className="w-full bg-transparent outline-none placeholder:text-slate-400"
            />
          </label>
          <FilterSelect
            name="kind"
            label="Type"
            value={filters.kind}
            options={[
              ["all", "Any type"],
              ["solo", "Solo"],
              ["studio", "Team studio"],
            ]}
          />
          <FilterSelect
            name="city"
            label="City"
            value={filters.city}
            options={[
              ["", "Any city"],
              ...data.cities.map((city) => [city, city] as [string, string]),
            ]}
          />
          <FilterSelect
            name="landing"
            label="Booking page"
            value={filters.landing}
            options={[
              ["any", "Booking page: any"],
              ["yes", "Has booking page"],
              ["no", "No booking page"],
            ]}
          />
          <FilterSelect
            name="sort"
            label="Sort"
            value={filters.sort}
            options={STUDIO_DIRECTORY_SORTS.map(
              (sort) => [sort, STUDIO_SORT_LABELS[sort]] as [string, string],
            )}
          />
          <Button type="submit" size="sm" className="h-9">
            Apply
          </Button>
          {hasFilters ? (
            <Button asChild size="sm" variant="ghost" className="h-9">
              <Link
                href={
                  buildStudioDirectoryHref(filters, {
                    q: "",
                    city: "",
                    kind: "all",
                    landing: "any",
                  }) as Route
                }
              >
                <X className="size-4" />
                Clear
              </Link>
            </Button>
          ) : null}
        </form>

        {data.rows.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={Building2}
              title="No studios match"
              description="Try another status tab or clear the filters."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1080px] text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs font-medium text-slate-500">
                  <th className="px-4 py-2.5">Studio</th>
                  <th className="px-4 py-2.5">Owner</th>
                  <th className="px-4 py-2.5">Photographer profile</th>
                  <th className="px-3 py-2.5 text-right">Enquiries</th>
                  <th className="px-3 py-2.5 text-right">Projects</th>
                  <th className="px-3 py-2.5 text-right">Payments</th>
                  <th className="px-3 py-2.5 text-right">Team</th>
                  <th className="px-4 py-2.5">Usage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.rows.map((studio) => {
                  const profileStatus = studio.photographer
                    ? getPhotographerStatusViewModel({
                        status: studio.photographer
                          .status as PhotographerWorkflowStatus | null,
                        isPublished: studio.photographer.isPublished,
                      })
                    : null;
                  return (
                    <tr
                      key={studio.id}
                      className="align-top hover:bg-slate-50/70"
                    >
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-950">
                          {studio.name}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {studio.kind === "studio" ? "Team studio" : "Solo"}
                          {studio.city ? ` · ${studio.city}` : ""}
                          {` · opened ${joinedFormatter.format(studio.createdAt)}`}
                        </p>
                        <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs">
                          {studio.landingSlug ? (
                            <a
                              href={`/book/${studio.landingSlug}`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 font-medium text-slate-700 hover:text-slate-950"
                            >
                              Booking page
                              <ExternalLink className="size-3" />
                            </a>
                          ) : (
                            <span className="text-slate-400">
                              No booking page
                            </span>
                          )}
                          {studio.acceptingEnquiries ? null : (
                            <span className="text-amber-700">
                              Not taking enquiries
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-slate-950">
                          {studio.owner.name ?? "Unknown"}
                        </p>
                        {studio.owner.email ? (
                          <p className="max-w-[220px] truncate text-xs text-slate-500">
                            {studio.owner.email}
                          </p>
                        ) : null}
                        {studio.owner.phone ? (
                          <a
                            href={`tel:${studio.owner.phone}`}
                            className="mt-0.5 inline-flex items-center gap-1 text-xs text-slate-600 hover:text-slate-950"
                          >
                            <Phone className="size-3" />
                            {studio.owner.phone}
                          </a>
                        ) : null}
                      </td>
                      <td className="px-4 py-3">
                        {studio.photographer ? (
                          <div className="flex items-start gap-2.5">
                            <span className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-slate-100 text-xs font-semibold text-slate-600">
                              {studio.photographer.avatar ? (
                                // biome-ignore lint/performance/noImgElement: uploaded assets are stored on an external host
                                <img
                                  src={studio.photographer.avatar}
                                  alt=""
                                  className="size-full object-cover"
                                />
                              ) : (
                                getProfileInitials(studio.photographer.name)
                              )}
                            </span>
                            <div className="min-w-0">
                              <Link
                                href={
                                  `/admin/photographer/${studio.photographer.id}` as Route
                                }
                                className="inline-flex items-center gap-1 font-medium text-slate-950 hover:underline"
                              >
                                {studio.photographer.name ?? "Untitled profile"}
                                <ArrowUpRight className="size-3.5 text-slate-400" />
                              </Link>
                              <div className="mt-1 flex flex-wrap items-center gap-2">
                                {profileStatus ? (
                                  <Badge variant={profileStatus.badgeVariant}>
                                    {profileStatus.label}
                                  </Badge>
                                ) : null}
                                {studio.photographer.slug &&
                                studio.photographer.isPublished ? (
                                  <a
                                    href={`/p/${studio.photographer.slug}`}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center gap-1 text-xs text-slate-600 hover:text-slate-950"
                                  >
                                    Public profile
                                    <ExternalLink className="size-3" />
                                  </a>
                                ) : null}
                              </div>
                            </div>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">
                            No photographer profile
                          </span>
                        )}
                      </td>
                      <Metric value={studio.enquiries} />
                      <Metric value={studio.projects} />
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-900">
                        {studio.revenue > 0 ? (
                          formatInr(studio.revenue)
                        ) : (
                          <span className="text-slate-300">0</span>
                        )}
                      </td>
                      <Metric value={studio.members} />
                      <td className="px-4 py-3">
                        <span
                          className={cn(
                            "inline-flex rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset",
                            USAGE_STYLES[studio.usage],
                          )}
                        >
                          {STUDIO_USAGE_LABELS[studio.usage]}
                        </span>
                        <p className="mt-1 text-xs text-slate-500">
                          {studio.lastActiveAt
                            ? `Last used ${formatLastActive(studio.lastActiveAt, now).toLowerCase()}`
                            : "Nothing recorded"}
                        </p>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-sm text-slate-500">
          <p>
            {formatCount(data.total)} studio{data.total === 1 ? "" : "s"}
            {data.totalPages > 1
              ? ` · page ${data.page} of ${data.totalPages}`
              : ""}
          </p>
          {data.totalPages > 1 ? (
            <div className="flex gap-2">
              <Button
                asChild={data.page > 1}
                size="sm"
                variant="outline"
                disabled={data.page <= 1}
              >
                {data.page > 1 ? (
                  <Link
                    href={
                      buildStudioDirectoryHref(filters, {
                        page: data.page - 1,
                      }) as Route
                    }
                  >
                    Previous
                  </Link>
                ) : (
                  "Previous"
                )}
              </Button>
              <Button
                asChild={data.page < data.totalPages}
                size="sm"
                variant="outline"
                disabled={data.page >= data.totalPages}
              >
                {data.page < data.totalPages ? (
                  <Link
                    href={
                      buildStudioDirectoryHref(filters, {
                        page: data.page + 1,
                      }) as Route
                    }
                  >
                    Next
                  </Link>
                ) : (
                  "Next"
                )}
              </Button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function Metric({ value }: { value: number }) {
  return (
    <td
      className={cn(
        "px-3 py-3 text-right font-mono tabular-nums",
        value === 0 ? "text-slate-300" : "text-slate-900",
      )}
    >
      {formatCount(value)}
    </td>
  );
}

function FilterSelect({
  name,
  label,
  value,
  options,
}: {
  name: string;
  label: string;
  value: string;
  options: [string, string][];
}) {
  return (
    <select
      name={name}
      aria-label={label}
      defaultValue={value}
      className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-sm text-slate-900 outline-none focus-visible:ring-2 focus-visible:ring-slate-300"
    >
      {options.map(([optionValue, optionLabel]) => (
        <option key={optionValue} value={optionValue}>
          {optionLabel}
        </option>
      ))}
    </select>
  );
}
