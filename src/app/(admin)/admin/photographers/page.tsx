import {
  AlertTriangle,
  ArrowUpDown,
  CalendarRange,
  ListChecks,
  MapPin,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import type { Route } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { Suspense } from "react";
import { AdminCreatePhotographerDialog } from "@/components/admin/admin-create-photographer-dialog";
import { AdminImpersonateButton } from "@/components/admin/admin-impersonate-button";
import { BulkSelectArea } from "@/components/admin/photographers/bulk-select-area";
import {
  PhotographersOverview,
  PhotographersOverviewSkeleton,
} from "@/components/admin/photographers/photographers-overview";
import { PageHeader } from "@/components/admin/ui/page-header";
import { AdminPhotographerFeatureToggle } from "@/components/review-workflow/admin-photographer-feature-toggle";
import { AdminPhotographerInlineReviewActions } from "@/components/review-workflow/admin-photographer-inline-review-actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { hasAdminPermission } from "@/lib/admin-permissions";
import {
  ADMIN_PHOTOGRAPHER_STALE_THRESHOLD_DAYS,
  buildAdminPhotographersHref,
  getAdminPhotographerListFilters,
  getAdminPhotographerSortLabel,
  getAdminPhotographerStageFilterLabel,
} from "@/lib/admin-photographer-list";
import {
  getPhotographerStatusViewModel,
  getProfileInitials,
} from "@/lib/photographer-presentation";
import type { SearchParamsRecord } from "@/lib/search-params";
import { cn } from "@/lib/utils";
import { getAdminAuthSession } from "@/server/auth/session";
import {
  getIssuePhotographerIds,
  getListRowExtras,
  ISSUE_LABELS,
  type ListRowExtras,
} from "@/server/services/admin-photographer-overview";
import {
  ADMIN_PHOTOGRAPHER_LIST_CITIES,
  ADMIN_PHOTOGRAPHER_LIST_SORTS,
  DEFAULT_ADMIN_PHOTOGRAPHER_LIST_SORT,
  DEFAULT_ADMIN_PHOTOGRAPHER_LIST_STATUS,
  getAdminPhotographerEntriesPage,
  getAdminPhotographerQuickFilterCounts,
} from "@/server/services/photographer";
import { ONBOARDING_STEPS } from "@/zod/helpers";
import type { AdminPhotographerListFilters } from "@/zod/schema/photographer";

const adminDateFormatter = new Intl.DateTimeFormat("en", {
  dateStyle: "medium",
});
const numberFormatter = new Intl.NumberFormat("en");

/** Profile completeness as a coloured bar and the first things missing. */
function HealthCell({ extras }: { extras: ListRowExtras | undefined }) {
  if (!extras) return <span className="text-slate-400">—</span>;
  const percent = Math.round(extras.score * 100);
  const color =
    percent >= 85
      ? "var(--viz-green)"
      : percent >= 60
        ? "var(--viz-orange)"
        : "var(--viz-red)";
  return (
    <div
      className="space-y-1.5"
      title={
        extras.missing.length
          ? `Missing: ${extras.missing.join(", ")}`
          : "Complete"
      }
    >
      <div className="flex items-center gap-2">
        <div className="h-1.5 w-20 overflow-hidden rounded-full bg-slate-100">
          <div
            className="h-full rounded-full"
            style={{ width: `${percent}%`, background: color }}
          />
        </div>
        <span className="text-xs font-medium tabular-nums" style={{ color }}>
          {percent}%
        </span>
      </div>
      <p className="line-clamp-2 text-xs text-slate-500">
        {extras.missing.length
          ? `Missing ${extras.missing.slice(0, 2).join(", ").toLowerCase()}${extras.missing.length > 2 ? ` +${extras.missing.length - 2}` : ""}`
          : "Complete profile"}
      </p>
    </div>
  );
}

const NON_TERMINAL_STATUSES = new Set([
  "submitted",
  "pending_verification",
  "on_hold",
]);

function getStuckInfo(
  status: string | null,
  updatedAt: Date,
): { isStale: boolean; text: string } | null {
  if (!status || !NON_TERMINAL_STATUSES.has(status)) {
    return null;
  }

  const days = Math.floor(
    (Date.now() - updatedAt.getTime()) / (24 * 60 * 60 * 1000),
  );

  if (days < 1) {
    return null;
  }

  return {
    isStale: days >= ADMIN_PHOTOGRAPHER_STALE_THRESHOLD_DAYS,
    text: `Stuck ${days}d`,
  };
}

type AdminPhotographersPageProps = {
  searchParams: Promise<SearchParamsRecord>;
};

export default async function AdminPhotographersPage({
  searchParams,
}: AdminPhotographersPageProps) {
  const params = await searchParams;
  const session = await getAdminAuthSession({ headers: await headers() });
  const canBulkApprove = hasAdminPermission(
    session.user.role,
    "photographer.review",
  );
  const canBulkFeature = hasAdminPermission(
    session.user.role,
    "photographer.feature",
  );
  const canImpersonate = hasAdminPermission(
    session.user.role,
    "photographer.impersonate",
  );
  const filters = getAdminPhotographerListFilters(params);
  const issueIds = filters.issue
    ? await getIssuePhotographerIds(filters.issue)
    : undefined;
  const [{ entries, page, pageSize, totalCount, totalPages }, quickCounts] =
    await Promise.all([
      getAdminPhotographerEntriesPage({
        ...filters,
        createdFrom: filters.createdFrom
          ? new Date(filters.createdFrom)
          : undefined,
        createdTo: filters.createdTo ? new Date(filters.createdTo) : undefined,
        photographerIds: issueIds,
      }),
      getAdminPhotographerQuickFilterCounts(),
    ]);
  const extras: Map<string, ListRowExtras> = await getListRowExtras(
    entries.map((entry) => entry.id),
  );
  const activeFilters = {
    ...filters,
    page,
  };
  const hasActiveFilters =
    Boolean(filters.query) ||
    filters.status !== DEFAULT_ADMIN_PHOTOGRAPHER_LIST_STATUS ||
    filters.sort !== DEFAULT_ADMIN_PHOTOGRAPHER_LIST_SORT ||
    filters.city !== "all" ||
    filters.onboardingStep !== "all" ||
    Boolean(filters.createdFrom) ||
    Boolean(filters.createdTo) ||
    filters.stale ||
    Boolean(filters.issue);
  const rangeStart = totalCount === 0 ? 0 : (page - 1) * pageSize + 1;
  const rangeEnd = totalCount === 0 ? 0 : rangeStart + entries.length - 1;
  const hasPreviousPage = page > 1;
  const hasNextPage = page < totalPages;

  const baseFilters: AdminPhotographerListFilters = {
    page: 1,
    query: "",
    sort: DEFAULT_ADMIN_PHOTOGRAPHER_LIST_SORT,
    status: DEFAULT_ADMIN_PHOTOGRAPHER_LIST_STATUS,
    city: "all",
    onboardingStep: "all",
    stale: false,
  };
  const quickFilters = [
    {
      count: quickCounts.total,
      href: buildAdminPhotographersHref(baseFilters),
      isActive: !hasActiveFilters,
      label: "All",
      tone: "default" as const,
    },
    {
      count: quickCounts.submitted,
      href: buildAdminPhotographersHref(baseFilters, { status: "submitted" }),
      isActive: filters.status === "submitted" && !filters.stale,
      label: "Submitted",
      tone: "default" as const,
    },
    {
      count: quickCounts.pendingVerification,
      href: buildAdminPhotographersHref(baseFilters, {
        status: "pending_verification",
      }),
      isActive: filters.status === "pending_verification" && !filters.stale,
      label: "Pending verification",
      tone: "default" as const,
    },
    {
      count: quickCounts.onHold,
      href: buildAdminPhotographersHref(baseFilters, { status: "on_hold" }),
      isActive: filters.status === "on_hold" && !filters.stale,
      label: "On hold",
      tone: "default" as const,
    },
    {
      count: quickCounts.stale,
      href: buildAdminPhotographersHref(baseFilters, { stale: true }),
      isActive: filters.stale,
      label: `Stale · ${ADMIN_PHOTOGRAPHER_STALE_THRESHOLD_DAYS}d+`,
      tone: "warning" as const,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Photographers"
        actions={<AdminCreatePhotographerDialog />}
      />

      {hasActiveFilters ? null : (
        <Suspense fallback={<PhotographersOverviewSkeleton />}>
          <PhotographersOverview />
        </Suspense>
      )}

      <div className="pt-2">
        <h2 className="text-base font-semibold text-slate-950">All profiles</h2>
        <p className="mt-0.5 text-sm text-slate-500">
          Health shows how complete each profile is; the last two columns are
          the past 30 days.
        </p>
      </div>

      <section className="flex flex-wrap items-center gap-2">
        {quickFilters.map((preset) => (
          <Link
            key={preset.label}
            href={preset.href}
            className={cn(
              "inline-flex h-9 items-center gap-2 rounded-full border px-3.5 text-sm font-medium transition-colors",
              preset.isActive
                ? preset.tone === "warning"
                  ? "border-destructive/30 bg-destructive/10 text-destructive"
                  : "border-primary/30 bg-primary text-primary-foreground"
                : preset.tone === "warning"
                  ? "border-destructive/20 text-destructive/80 hover:bg-destructive/5"
                  : "border-slate-200 text-slate-500 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-950",
            )}
          >
            {preset.tone === "warning" ? (
              <AlertTriangle className="size-3.5" />
            ) : null}
            {preset.label}
            <span
              className={cn(
                "inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-xs tabular-nums",
                preset.isActive
                  ? "bg-background/20"
                  : "bg-slate-100 text-slate-500",
              )}
            >
              {numberFormatter.format(preset.count)}
            </span>
          </Link>
        ))}
      </section>

      {filters.issue ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[color-mix(in_oklab,var(--viz-orange)_35%,transparent)] bg-[color-mix(in_oklab,var(--viz-orange)_8%,transparent)] px-4 py-3 text-sm">
          <p className="flex items-center gap-2 text-slate-800">
            <AlertTriangle className="size-4 text-[var(--viz-orange)]" />
            Action item:{" "}
            <span className="font-medium">{ISSUE_LABELS[filters.issue]}</span>
            <span className="text-slate-500">
              ({numberFormatter.format(issueIds?.length ?? 0)})
            </span>
          </p>
          <Link
            href={
              buildAdminPhotographersHref(activeFilters, {
                issue: undefined,
                page: 1,
              }) as Route
            }
            className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-950"
          >
            <X className="size-3.5" /> Clear
          </Link>
        </div>
      ) : null}

      <section className="rounded-lg border border-slate-200 bg-slate-50 p-3">
        <form method="get" className="flex flex-wrap items-center gap-2">
          {filters.issue ? (
            <input type="hidden" name="issue" value={filters.issue} />
          ) : null}
          <input type="hidden" name="page" value="1" />

          <div className="relative order-1 w-full sm:w-64 md:flex-1 md:basis-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
            <Input
              name="q"
              defaultValue={filters.query}
              placeholder="Search by name or email"
              className="h-10 rounded-full border-slate-200 bg-white pl-9 shadow-none"
            />
          </div>

          <Select name="status" defaultValue={filters.status}>
            <SelectTrigger className="order-2 h-10 rounded-full">
              <SlidersHorizontal className="size-4 text-slate-400" />
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              <SelectItem value="draft">Drafts</SelectItem>
              <SelectItem value="submitted">Submitted</SelectItem>
              <SelectItem value="pending_verification">
                Pending Verification
              </SelectItem>
              <SelectItem value="on_hold">On hold</SelectItem>
              <SelectItem value="rejected">Rejected</SelectItem>
              <SelectItem value="approved">Approved</SelectItem>
            </SelectContent>
          </Select>

          <Select name="city" defaultValue={filters.city}>
            <SelectTrigger className="order-3 h-10 rounded-full">
              <MapPin className="size-4 text-slate-400" />
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ADMIN_PHOTOGRAPHER_LIST_CITIES.map((city) => (
                <SelectItem key={city} value={city}>
                  {city === "all" ? "All cities" : city}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select name="stage" defaultValue={String(filters.onboardingStep)}>
            <SelectTrigger className="order-4 h-10 rounded-full">
              <ListChecks className="size-4 text-slate-400" />
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All stages</SelectItem>
              {ONBOARDING_STEPS.map((step) => (
                <SelectItem key={step} value={String(step)}>
                  {getAdminPhotographerStageFilterLabel(step)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select name="sort" defaultValue={filters.sort}>
            <SelectTrigger className="order-5 h-10 rounded-full">
              <ArrowUpDown className="size-4 text-slate-400" />
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ADMIN_PHOTOGRAPHER_LIST_SORTS.map((sort) => (
                <SelectItem key={sort} value={sort}>
                  {getAdminPhotographerSortLabel(sort)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <div className="order-6 flex h-10 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 text-sm shadow-sm">
            <CalendarRange className="size-4 shrink-0 text-slate-400" />
            <input
              type="date"
              name="from"
              defaultValue={filters.createdFrom ?? ""}
              aria-label="Created from"
              className="w-26 bg-transparent text-sm text-slate-950 outline-none"
            />
            <span className="text-slate-400">–</span>
            <input
              type="date"
              name="to"
              defaultValue={filters.createdTo ?? ""}
              aria-label="Created to"
              className="w-26 bg-transparent text-sm text-slate-950 outline-none"
            />
          </div>

          <label className="order-7 inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 text-sm text-slate-950 shadow-sm transition-colors has-checked:border-destructive/40 has-checked:bg-destructive/10 has-checked:text-destructive">
            <input
              type="checkbox"
              name="stale"
              value="1"
              defaultChecked={filters.stale}
              className="sr-only"
            />
            <AlertTriangle className="size-4" />
            Stale only
          </label>

          <div className="order-8 flex items-center gap-2">
            <Button type="submit" className="h-10 rounded-full">
              Apply
            </Button>
            {hasActiveFilters ? (
              <Button
                asChild
                variant="ghost"
                className="h-10 rounded-full text-slate-500"
              >
                <Link href="/admin/photographers">
                  <X className="size-4" />
                  Clear
                </Link>
              </Button>
            ) : null}
          </div>
        </form>
      </section>

      {entries.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-200 px-6 py-16 text-center">
          <h2 className="text-xl font-semibold text-slate-950">
            {hasActiveFilters
              ? "No photographer entries match these filters"
              : "No photographer entries yet"}
          </h2>
          <p className="mt-2 text-sm text-slate-500">
            {hasActiveFilters
              ? "Try widening the search, changing filters, or resetting them."
              : "Photographer submissions will appear here once onboarding starts."}
          </p>
          {hasActiveFilters ? (
            <div className="mt-5">
              <Button asChild variant="outline" className="rounded-full">
                <Link href="/admin/photographers">Reset filters</Link>
              </Button>
            </div>
          ) : null}
        </div>
      ) : (
        <section className="overflow-hidden rounded-lg border border-slate-200">
          <div className="flex flex-col gap-2 border-b border-slate-200 bg-slate-50 px-5 py-3 text-sm text-slate-500 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <p>
              Showing{" "}
              <span className="font-medium text-slate-950">
                {rangeStart}-{rangeEnd}
              </span>{" "}
              of {totalCount} photographer
              {totalCount === 1 ? "" : "s"}
            </p>
          </div>

          <BulkSelectArea
            canApprove={canBulkApprove}
            canFeature={canBulkFeature}
          >
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1180px] text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-medium text-slate-500">
                    <th className="w-10 py-3 pl-5 sm:pl-6">
                      <input
                        type="checkbox"
                        data-bulk-all
                        aria-label="Select all photographers on this page"
                        className="size-4 cursor-pointer accent-slate-950"
                      />
                    </th>
                    <th className="px-5 py-3 sm:px-6">Photographer</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Profile health</th>
                    <th
                      className="px-4 py-3 text-right"
                      title="Browser-counted profile views, last 30 days"
                    >
                      Views
                    </th>
                    <th
                      className="px-4 py-3 text-right"
                      title="Enquiries via the P4U profile and booking page, last 30 days"
                    >
                      Enquiries
                    </th>
                    <th className="px-4 py-3">Visibility</th>
                    <th className="px-4 py-3">Updated</th>
                    <th className="px-5 py-3 text-right sm:px-6">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {entries.map((entry) => {
                    const returnTo = buildAdminPhotographersHref(activeFilters);
                    const detailParams = new URLSearchParams({
                      returnTo,
                    });
                    const href = `/admin/photographer/${entry.id}?${detailParams.toString()}`;
                    const status = getPhotographerStatusViewModel(entry);
                    const stuck = getStuckInfo(entry.status, entry.updatedAt);
                    const secondaryStatusLine = stuck
                      ? {
                          className: stuck.isStale
                            ? "text-xs font-medium text-destructive"
                            : "text-xs text-slate-500",
                          text: stuck.text,
                        }
                      : {
                          className: "text-xs text-slate-500",
                          text: entry.reviewedAt
                            ? `Reviewed ${adminDateFormatter.format(entry.reviewedAt)}`
                            : "Not reviewed yet",
                        };

                    const rowExtras = extras.get(entry.id);
                    const stepPercent =
                      (entry.onboardingStep / ONBOARDING_STEPS.length) * 100;

                    return (
                      <tr
                        key={entry.id}
                        className="border-b border-slate-100 transition-colors hover:bg-slate-50/70"
                      >
                        <td className="w-10 py-3.5 pl-5 align-top sm:pl-6">
                          <input
                            type="checkbox"
                            data-bulk-id={entry.id}
                            aria-label={`Select ${entry.name ?? "photographer"}`}
                            className="mt-3 size-4 cursor-pointer accent-slate-950"
                          />
                        </td>
                        <td className="px-5 py-3.5 align-top sm:px-6">
                          <div className="flex items-start gap-3">
                            <div className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-slate-100 text-sm font-semibold text-slate-600 ring-2 ring-white">
                              {entry.avatar ? (
                                <>
                                  {/* biome-ignore lint/performance/noImgElement: uploaded assets are stored on an external host */}
                                  <img
                                    src={entry.avatar}
                                    alt=""
                                    className="h-full w-full object-cover"
                                  />
                                </>
                              ) : (
                                getProfileInitials(entry.name)
                              )}
                            </div>

                            <div className="min-w-0 space-y-0.5">
                              <Link
                                href={href}
                                className="block max-w-[240px] truncate font-medium text-slate-950 transition hover:text-primary"
                              >
                                {entry.name ?? "Untitled photographer profile"}
                              </Link>
                              <p className="flex items-center gap-1 text-xs text-slate-500">
                                <MapPin className="size-3 shrink-0" />
                                {entry.locationCity ?? "No city"}
                                <span className="text-slate-300">·</span>
                                <span
                                  className={cn(
                                    "size-1.5 rounded-full",
                                    entry.contact?.emailVerified
                                      ? "bg-emerald-500"
                                      : "bg-slate-300",
                                  )}
                                  title={
                                    entry.contact?.emailVerified
                                      ? "Verified email"
                                      : "Email not verified"
                                  }
                                />
                                <span
                                  className="max-w-[150px] truncate"
                                  title={entry.contact?.email ?? undefined}
                                >
                                  {entry.contact?.email ||
                                    entry.contact?.phone ||
                                    "No contact yet"}
                                </span>
                              </p>
                              {entry.status === "draft" ? (
                                <div
                                  className="flex items-center gap-1.5 pt-0.5"
                                  title={`Onboarding step ${entry.onboardingStep} of ${ONBOARDING_STEPS.length}`}
                                >
                                  <div className="h-1 w-16 overflow-hidden rounded-full bg-slate-100">
                                    <div
                                      className="h-full rounded-full bg-[var(--viz-orange)]"
                                      style={{ width: `${stepPercent}%` }}
                                    />
                                  </div>
                                  <span className="text-[11px] text-slate-500">
                                    Step {entry.onboardingStep}/
                                    {ONBOARDING_STEPS.length}
                                  </span>
                                </div>
                              ) : null}
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3.5 align-top">
                          <div className="space-y-1.5">
                            <Badge
                              variant={status.badgeVariant}
                              className="h-auto whitespace-normal"
                            >
                              {status.label}
                            </Badge>
                            <p className={secondaryStatusLine.className}>
                              {secondaryStatusLine.text}
                            </p>
                          </div>
                        </td>
                        <td className="px-4 py-3.5 align-top">
                          <HealthCell extras={rowExtras} />
                        </td>
                        <td className="px-4 py-3.5 text-right align-top tabular-nums">
                          {entry.isPublished ? (
                            <Link
                              href={
                                `/admin/traffic/photographers/${entry.id}?range=30d` as Route
                              }
                              className="font-medium hover:underline"
                              title="Open engagement"
                            >
                              {numberFormatter.format(rowExtras?.views ?? 0)}
                            </Link>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-right align-top tabular-nums">
                          {rowExtras &&
                          rowExtras.enquiries + rowExtras.landingEnquiries >
                            0 ? (
                            <span className="font-medium">
                              {numberFormatter.format(
                                rowExtras.enquiries +
                                  rowExtras.landingEnquiries,
                              )}
                            </span>
                          ) : (
                            <span className="text-slate-400">0</span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 align-top">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge
                              variant={
                                entry.isPublished ? "secondary" : "outline"
                              }
                            >
                              {entry.isPublished ? "Live" : "Hidden"}
                            </Badge>
                            <AdminPhotographerFeatureToggle
                              photographerId={entry.id}
                              isFeatured={entry.isFeatured}
                              size="sm"
                            />
                          </div>
                        </td>
                        <td className="px-4 py-3.5 align-top text-slate-500">
                          <p className="whitespace-nowrap">
                            {adminDateFormatter.format(entry.updatedAt)}
                          </p>
                          <p className="text-xs whitespace-nowrap">
                            Joined {adminDateFormatter.format(entry.createdAt)}
                          </p>
                        </td>
                        <td className="px-5 py-3.5 align-top sm:px-6">
                          <div className="flex flex-wrap items-center justify-end gap-1">
                            <Button asChild variant="outline" size="sm">
                              <Link href={href}>Open</Link>
                            </Button>
                            {canImpersonate ? (
                              <AdminImpersonateButton
                                userId={entry.userId}
                                photographerName={entry.name}
                              />
                            ) : null}
                            <AdminPhotographerInlineReviewActions
                              photographerId={entry.id}
                              photographerName={entry.name ?? ""}
                              status={entry.status ?? "draft"}
                            />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </BulkSelectArea>

          <div className="flex flex-col gap-3 border-t border-slate-200 bg-slate-50 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <p className="text-sm text-slate-500">
              Page {page} of {totalPages}
            </p>

            <div className="flex items-center gap-2">
              {hasPreviousPage ? (
                <Button
                  asChild
                  variant="outline"
                  size="sm"
                  className="rounded-full"
                >
                  <Link
                    href={buildAdminPhotographersHref(activeFilters, {
                      page: page - 1,
                    })}
                  >
                    Previous
                  </Link>
                </Button>
              ) : (
                <Button
                  variant="outline"
                  size="sm"
                  disabled
                  className="rounded-full"
                >
                  Previous
                </Button>
              )}

              {hasNextPage ? (
                <Button
                  asChild
                  variant="outline"
                  size="sm"
                  className="rounded-full"
                >
                  <Link
                    href={buildAdminPhotographersHref(activeFilters, {
                      page: page + 1,
                    })}
                  >
                    Next
                  </Link>
                </Button>
              ) : (
                <Button
                  variant="outline"
                  size="sm"
                  disabled
                  className="rounded-full"
                >
                  Next
                </Button>
              )}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
