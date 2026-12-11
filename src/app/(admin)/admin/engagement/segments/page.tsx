import { Download, ExternalLink, Phone, Search } from "lucide-react";
import type { Metadata, Route } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { EngagementNav } from "@/components/admin/engagement-nav";
import { EmptyState } from "@/components/admin/ui/empty-state";
import { PageHeader } from "@/components/admin/ui/page-header";
import { WhatsAppGlyph } from "@/components/brand-icons";
import { Badge } from "@/components/ui/badge";
import {
  formatCount,
  formatDate,
  formatLastActive,
} from "@/lib/admin-analytics-format";
import { formatPhoneNumber } from "@/lib/phone";
import {
  parseSalesSegment,
  parseSalesSort,
  SALES_SEGMENT_META,
  SALES_SEGMENTS,
  SALES_SORT_LABELS,
  SALES_SORTS,
  SALES_WINDOW_DAYS,
  type SalesSegment,
  type SalesSort,
} from "@/lib/sales-segments";
import {
  getSearchParamFirstValue,
  type SearchParamsRecord,
} from "@/lib/search-params";
import { whatsappLink } from "@/lib/studio";
import { cn } from "@/lib/utils";
import { getAdminAuthSession } from "@/server/auth/session";
import {
  filterSalesProspects,
  getSalesProspects,
  type SalesProspect,
  sortSalesProspects,
  summariseSalesSegments,
} from "@/server/services/admin-sales-segments";

export const metadata: Metadata = { title: "Sales segments" };

const BASE_PATH = "/admin/engagement/segments";
const PAGE_SIZE = 50;

const STATUS_LABELS: Record<string, string> = {
  draft: "Draft",
  submitted: "Pending review",
  approved: "Approved",
  rejected: "Rejected",
  on_hold: "On hold",
  pending_verification: "Imported",
};

const SEGMENT_STYLES: Record<SalesSegment, string> = {
  warm: "data-[active=true]:border-orange-500 data-[active=true]:ring-orange-500",
  listed: "data-[active=true]:border-sky-500 data-[active=true]:ring-sky-500",
  cold: "data-[active=true]:border-slate-500 data-[active=true]:ring-slate-500",
  excluded:
    "data-[active=true]:border-slate-400 data-[active=true]:ring-slate-400",
};

const LETTER_STYLES: Record<SalesSegment, string> = {
  warm: "bg-orange-100 text-orange-700",
  listed: "bg-sky-100 text-sky-700",
  cold: "bg-slate-200 text-slate-700",
  excluded: "bg-slate-100 text-slate-500",
};

type Query = {
  segment: SalesSegment;
  sort: SalesSort;
  q: string;
  city: string;
  page: number;
};

function href(query: Query, patch: Partial<Query> = {}) {
  const next = { ...query, page: 1, ...patch };
  const params = new URLSearchParams();
  params.set("segment", next.segment);
  if (next.sort !== "engaged") params.set("sort", next.sort);
  if (next.q) params.set("q", next.q);
  if (next.city) params.set("city", next.city);
  if (next.page > 1) params.set("page", String(next.page));
  return `${BASE_PATH}?${params.toString()}` as Route;
}

function firstName(name: string) {
  return name.split(/\s+/)[0] ?? name;
}

export default async function SalesSegmentsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParamsRecord>;
}) {
  await getAdminAuthSession({
    headers: await headers(),
    permission: "photographer.view",
  });
  const params = await searchParams;
  const query: Query = {
    segment: parseSalesSegment(getSearchParamFirstValue(params.segment)),
    sort: parseSalesSort(getSearchParamFirstValue(params.sort)),
    q: getSearchParamFirstValue(params.q)?.trim().slice(0, 100) ?? "",
    city: getSearchParamFirstValue(params.city)?.trim() ?? "",
    page: Math.max(
      1,
      Number.parseInt(getSearchParamFirstValue(params.page) ?? "1", 10) || 1,
    ),
  };

  const prospects = await getSalesProspects();
  const summary = summariseSalesSegments(prospects);
  const filtered = sortSalesProspects(
    filterSalesProspects(prospects, query),
    query.sort,
  );
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const page = Math.min(query.page, pageCount);
  const rows = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const meta = SALES_SEGMENT_META[query.segment];

  const exportParams = new URLSearchParams({ segment: query.segment });
  if (query.q) exportParams.set("q", query.q);
  if (query.city) exportParams.set("city", query.city);
  if (query.sort !== "engaged") exportParams.set("sort", query.sort);

  const cardDetail: Record<SalesSegment, string> = {
    warm: `${formatCount(summary.warm.withEnquiries)} with enquiries · ${formatCount(summary.warm.usedStudio)} opened Studio`,
    listed: `${formatCount(summary.listed.approved)} approved · ${formatCount(summary.listed.pending)} pending or on hold`,
    cold: `${formatCount(summary.cold.drafts)} drafts · ${formatCount(summary.cold.imported)} imported · ${formatCount(summary.cold.noProfile)} no profile`,
    excluded: `${formatCount(summary.excluded.customers)} customers · ${formatCount(summary.excluded.rejected)} rejected`,
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Engagement"
        description={`Who to approach for P4U Studio, from the last ${SALES_WINDOW_DAYS} days of activity. Counted live on every load.`}
      />
      <EngagementNav active="segments" />

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {SALES_SEGMENTS.map((segment) => {
          const info = SALES_SEGMENT_META[segment];
          const counts = summary[segment];
          return (
            <Link
              key={segment}
              href={href(query, { segment, q: "", city: "" })}
              data-active={segment === query.segment}
              aria-current={segment === query.segment ? "page" : undefined}
              className={cn(
                "block rounded-lg border border-slate-200 bg-white p-4 transition hover:border-slate-300 data-[active=true]:ring-1",
                SEGMENT_STYLES[segment],
              )}
            >
              <div className="flex items-center gap-2">
                <span
                  className={cn(
                    "flex size-6 items-center justify-center rounded-md text-xs font-semibold",
                    LETTER_STYLES[segment],
                  )}
                >
                  {info.letter}
                </span>
                <span className="text-sm font-medium text-slate-700">
                  {info.label}
                </span>
              </div>
              <p className="mt-3 text-3xl font-semibold tracking-tight text-slate-950 tabular-nums">
                {formatCount(counts.total)}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {cardDetail[segment]}
              </p>
              {"withPhone" in counts ? (
                <p className="mt-1 text-xs text-slate-500">
                  {formatCount(counts.withPhone)} have a phone number
                </p>
              ) : null}
            </Link>
          );
        })}
      </section>

      <section className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm">
        <p className="text-slate-700">
          <span className="font-medium text-slate-950">Who: </span>
          {meta.who}
        </p>
        <p className="mt-1 text-slate-700">
          <span className="font-medium text-slate-950">Approach: </span>
          {meta.approach}
        </p>
      </section>

      <form action={BASE_PATH} className="flex flex-wrap items-center gap-2">
        <input type="hidden" name="segment" value={query.segment} />
        {query.sort !== "engaged" ? (
          <input type="hidden" name="sort" value={query.sort} />
        ) : null}
        <label className="relative min-w-56 flex-1">
          <span className="sr-only">Search</span>
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
          <input
            name="q"
            defaultValue={query.q}
            placeholder="Name, profile link, email or phone"
            className="h-9 w-full rounded-md border border-slate-200 bg-white pr-3 pl-9 text-sm outline-none focus:border-slate-400"
          />
        </label>
        <label>
          <span className="sr-only">City</span>
          <select
            name="city"
            defaultValue={query.city}
            className="h-9 rounded-md border border-slate-200 bg-white px-2 text-sm"
          >
            <option value="">All cities</option>
            {summary.cities.map((city) => (
              <option key={city} value={city}>
                {city}
              </option>
            ))}
          </select>
        </label>
        <button
          type="submit"
          className="h-9 rounded-md bg-slate-900 px-3 text-sm font-medium text-white hover:bg-slate-700"
        >
          Apply
        </button>
        <a
          href={`${BASE_PATH}/export?${exportParams.toString()}`}
          className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          <Download className="size-4" />
          Export CSV ({formatCount(filtered.length)})
        </a>
      </form>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <span className="text-slate-500">Sort:</span>
        {SALES_SORTS.map((sort) => (
          <Link
            key={sort}
            href={href(query, { sort })}
            aria-current={sort === query.sort ? "true" : undefined}
            className={cn(
              "transition",
              sort === query.sort
                ? "font-medium text-slate-950 underline underline-offset-4"
                : "text-slate-500 hover:text-slate-900",
            )}
          >
            {SALES_SORT_LABELS[sort]}
          </Link>
        ))}
        <span className="ml-auto text-slate-500">
          {formatCount(filtered.length)}{" "}
          {filtered.length === 1 ? "person" : "people"}
        </span>
      </div>

      {rows.length === 0 ? (
        <EmptyState
          title="No one here"
          description={
            query.q || query.city
              ? "Nobody in this segment matches the search."
              : "Nobody falls into this segment right now."
          }
        />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="w-full min-w-[1100px] text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs text-slate-500">
                <th className="px-4 py-2.5 font-medium">Photographer</th>
                <th className="px-4 py-2.5 font-medium">Reach</th>
                <th className="px-4 py-2.5 font-medium">
                  Profile, last {SALES_WINDOW_DAYS} days
                </th>
                <th className="px-4 py-2.5 font-medium">Studio</th>
                <th className="px-4 py-2.5 text-right font-medium">
                  Last active
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <ProspectRow key={row.key} row={row} />
              ))}
            </tbody>
          </table>
        </div>
      )}

      {pageCount > 1 ? (
        <nav
          aria-label="Pagination"
          className="flex items-center justify-between text-sm"
        >
          <span className="text-slate-500">
            Page {page} of {pageCount}
          </span>
          <div className="flex gap-2">
            {page > 1 ? (
              <Link
                href={href(query, { page: page - 1, sort: query.sort })}
                className="rounded-md border border-slate-200 bg-white px-3 py-1.5 hover:bg-slate-50"
              >
                Previous
              </Link>
            ) : null}
            {page < pageCount ? (
              <Link
                href={href(query, { page: page + 1, sort: query.sort })}
                className="rounded-md border border-slate-200 bg-white px-3 py-1.5 hover:bg-slate-50"
              >
                Next
              </Link>
            ) : null}
          </div>
        </nav>
      ) : null}

      <details className="rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm text-slate-600">
        <summary className="cursor-pointer font-medium text-slate-900">
          How these numbers are counted
        </summary>
        <ul className="mt-3 list-disc space-y-1.5 pl-5">
          <li>
            <b>Views and visitors</b>: profile opens by real people in the last{" "}
            {SALES_WINDOW_DAYS} days, the same count as the Marketplace tab.
          </li>
          <li>
            <b>Taps</b>: Call and Email taps on the profile. “Stopped” are
            signed-out visitors who tapped and were sent to sign in.
          </li>
          <li>
            <b>Enquiries</b>: profile enquiry form plus signed-in Call taps
            logged as leads in the photographer’s Studio.
          </li>
          <li>
            <b>Opened Studio</b>: the photographer has opened Studio’s Enquiries
            screen at least once (that creates their booking page). Studio
            visits only count people who accepted analytics cookies.
          </li>
          <li>
            <b>Quotes, projects, added</b>: everything the photographer has made
            in Studio, all time.
          </li>
          <li>
            <b>Last active</b>: latest of sign-in, site visit and Studio
            activity.
          </li>
          <li>
            Paying, trial and past-due Studio customers are under Not targeted.
            Ex-customers stay in their segment, marked “Ex-customer”.
          </li>
        </ul>
      </details>
    </div>
  );
}

function Num({ value, label }: { value: number; label: string }) {
  return (
    <span className={value > 0 ? "text-slate-950" : "text-slate-400"}>
      <span className="font-medium tabular-nums">{formatCount(value)}</span>{" "}
      {label}
    </span>
  );
}

function ProspectRow({ row }: { row: SalesProspect }) {
  const taps = row.calls + row.emails + row.gated;
  const message = `Hi ${firstName(row.name)}, `;

  return (
    <tr className="border-b border-slate-100 align-top last:border-0">
      <td className="max-w-72 px-4 py-3">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {row.photographerId ? (
            <Link
              href={`/admin/photographer/${row.photographerId}` as Route}
              className="font-medium text-slate-950 hover:underline"
            >
              {row.name}
            </Link>
          ) : (
            <span className="font-medium text-slate-950">{row.name}</span>
          )}
          {row.slug && row.isPublished ? (
            <a
              href={`/p/${row.slug}`}
              target="_blank"
              rel="noopener"
              aria-label="Open public profile"
              className="text-slate-400 hover:text-slate-700"
            >
              <ExternalLink className="size-3.5" />
            </a>
          ) : null}
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
          <Badge variant="outline" className="font-normal">
            {row.status
              ? (STATUS_LABELS[row.status] ?? row.status)
              : "No profile"}
          </Badge>
          <span>{row.city ?? "No city"}</span>
          <span>· joined {formatDate(row.signedUpAt)}</span>
        </div>
        <p className="mt-1.5 text-xs text-slate-600">{row.reason}</p>
      </td>

      <td className="px-4 py-3">
        {row.phone ? (
          <div className="space-y-1.5">
            <p className="font-medium text-slate-950 tabular-nums">
              {formatPhoneNumber(row.phone)}
            </p>
            <div className="flex gap-1.5">
              <a
                href={whatsappLink(row.phone, message)}
                target="_blank"
                rel="noopener"
                className="inline-flex h-7 items-center gap-1 rounded-md bg-[#25D366] px-2 text-xs font-medium text-white hover:bg-[#1ebe5b]"
              >
                <WhatsAppGlyph className="size-3.5" />
                WhatsApp
              </a>
              <a
                href={`tel:${row.phone}`}
                className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 px-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Phone className="size-3.5" />
                Call
              </a>
            </div>
            <p className="text-xs text-slate-400">
              From{" "}
              {row.phoneSource === "login" ? "WhatsApp login" : row.phoneSource}
            </p>
          </div>
        ) : (
          <p className="text-slate-400">No phone</p>
        )}
        {row.email ? (
          <p className="mt-1 max-w-48 truncate text-xs text-slate-500">
            {row.email}
          </p>
        ) : null}
      </td>

      <td className="px-4 py-3">
        <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
          <Num value={row.views} label="views" />
          <Num value={row.visitors} label="visitors" />
          <Num value={row.p4uEnquiries} label="enquiries" />
          <Num value={row.saves} label="saves" />
          <span
            className={
              taps > 0
                ? "col-span-2 text-slate-950"
                : "col-span-2 text-slate-400"
            }
          >
            <span className="font-medium tabular-nums">
              {formatCount(taps)}
            </span>{" "}
            taps
            {taps > 0
              ? ` (${row.calls} call · ${row.emails} email · ${row.gated} stopped)`
              : ""}
          </span>
        </div>
      </td>

      <td className="px-4 py-3">
        {row.openedStudio || row.studioSessions > 0 ? (
          <div className="space-y-1 text-xs">
            <p>
              {row.bookingPageLive && row.bookingPageSlug ? (
                <a
                  href={`/book/${row.bookingPageSlug}`}
                  target="_blank"
                  rel="noopener"
                  className="font-medium text-emerald-700 hover:underline"
                >
                  Booking page live
                </a>
              ) : (
                <span className="text-slate-500">
                  {row.openedStudio ? "Booking page off" : "No booking page"}
                </span>
              )}
              {row.bookingPageVisits > 0 || row.bookingPageEnquiries > 0 ? (
                <span className="text-slate-500">
                  {" "}
                  · {row.bookingPageVisits} visits · {row.bookingPageEnquiries}{" "}
                  enquiries
                </span>
              ) : null}
            </p>
            <div className="flex flex-wrap gap-x-3">
              <Num value={row.manualEnquiries} label="added" />
              <Num value={row.quotations} label="quotes" />
              <Num value={row.projects} label="projects" />
            </div>
            <p className="text-slate-500">
              {row.studioSessions > 0
                ? `${row.studioSessions} Studio visits · `
                : ""}
              last used {formatLastActive(row.lastStudioActivityAt)}
            </p>
            {row.subscriptionStatus ? (
              <p className="text-slate-500">
                Plan: {row.subscriptionStatus.replaceAll("_", " ")}
              </p>
            ) : null}
          </div>
        ) : (
          <p className="text-xs text-slate-400">Never opened</p>
        )}
      </td>

      <td className="px-4 py-3 text-right text-xs whitespace-nowrap text-slate-700">
        {formatLastActive(row.lastActiveAt)}
      </td>
    </tr>
  );
}
