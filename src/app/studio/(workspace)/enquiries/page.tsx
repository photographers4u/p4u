import { Inbox, Plus } from "lucide-react";
import type { Metadata, Route } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { EnquiryAvailabilityToggle } from "@/components/studio/enquiry-availability-toggle";
import type { EnquiryQuoteSummary } from "@/components/studio/enquiry-row-actions";
import { EnquirySheet } from "@/components/studio/enquiry-sheet";
import { EnquiryTableRow } from "@/components/studio/enquiry-table-row";
import { LandingPageEditor } from "@/components/studio/landing-page-editor";
import { LeadAnalytics } from "@/components/studio/lead-analytics";
import { listLimit, ShowMoreLink } from "@/components/studio/show-more-link";
import { StudioFilters } from "@/components/studio/studio-filters";
import {
  EmptyState,
  LinkTabs,
  StudioPageHeader,
  TableShell,
  Th,
} from "@/components/studio/studio-ui";
import { Button } from "@/components/ui/button";
import type { SearchParamsRecord } from "@/lib/search-params";
import {
  enquirySourceLabels,
  enquiryStatusLabels,
  enquiryStatusStyles,
  quotationTotals,
  toOptions,
} from "@/lib/studio";
import { cn } from "@/lib/utils";
import { studioEnquiryDal } from "@/server/db/dal/studio";
import { studioQuotationDal } from "@/server/db/dal/studio-ops";
import {
  getStudioPageContext,
  listEnquiries,
  listMembers,
} from "@/server/services/studio";
import {
  analyticsRangeValues,
  ensureLandingPage,
  getLeadAnalytics,
  isAcceptingEnquiries,
} from "@/server/services/studio-leads";
import { getQuoteSettings } from "@/server/services/studio-ops";
import { enquirySourceValues, enquiryStatusValues } from "@/zod/schema/studio";

export const metadata: Metadata = { title: "Enquiries" };

function PausedNotice() {
  return (
    <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
      <span className="font-medium">New enquiries are paused.</span> Your
      Photographers4U profile and landing page show that you&apos;re not taking
      enquiries, and clients can&apos;t send new ones or call you from your
      profile. Existing enquiries and projects aren&apos;t affected.
    </div>
  );
}

function pickParam<T extends string>(
  values: readonly T[],
  value: string | string[] | undefined,
) {
  return values.find((candidate) => candidate === value);
}

export default async function StudioEnquiriesPage({
  searchParams,
}: {
  searchParams: Promise<SearchParamsRecord>;
}) {
  const { user, studio } = await getStudioPageContext(await headers());
  const params = await searchParams;
  // Follow-ups moved to their own page; keep old links working.
  if (params.tab === "follow-ups") redirect("/studio/follow-ups");
  const tab =
    params.tab === "landing" || params.tab === "analytics"
      ? params.tab
      : "enquiries";
  const accepting = isAcceptingEnquiries(studio);
  const availabilityToggle = (
    <EnquiryAvailabilityToggle acceptingEnquiries={accepting} />
  );
  const pausedNotice = accepting ? null : <PausedNotice />;
  const tabs = (
    <LinkTabs
      tabs={[
        {
          label: "Enquiries",
          href: "/studio/enquiries",
          active: tab === "enquiries",
        },
        {
          label: "Landing page",
          href: "/studio/enquiries?tab=landing",
          active: tab === "landing",
        },
        {
          label: "Analytics",
          href: "/studio/enquiries?tab=analytics",
          active: tab === "analytics",
        },
      ]}
    />
  );

  if (tab === "landing") {
    const page = await ensureLandingPage(studio);
    return (
      <>
        <StudioPageHeader
          title="Enquiries"
          subtitle="Your own enquiry page for Instagram bio, WhatsApp, ads and your website"
          actions={availabilityToggle}
        />
        {tabs}
        {pausedNotice}
        <LandingPageEditor
          page={page}
          studioName={studio.name}
          studioPhone={studio.phone}
        />
      </>
    );
  }

  if (tab === "analytics") {
    const range =
      analyticsRangeValues.find((value) => value === params.range) ?? "30";
    return (
      <>
        <StudioPageHeader
          title="Enquiries"
          subtitle="Which links, platforms and campaigns bring you clients"
          actions={availabilityToggle}
        />
        {tabs}
        {pausedNotice}
        <LeadAnalytics
          data={await getLeadAnalytics(studio, range)}
          range={range}
        />
      </>
    );
  }

  const q = typeof params.q === "string" ? params.q : undefined;
  const status = pickParam(enquiryStatusValues, params.status);
  const source = pickParam(enquirySourceValues, params.source);
  const assignedTo =
    typeof params.assignedTo === "string" ? params.assignedTo : undefined;

  const limit = listLimit(params);
  const [members, enquiries, statusCounts] = await Promise.all([
    listMembers(user.id),
    listEnquiries(user.id, { q, status, source, assignedTo, limit }),
    studioEnquiryDal.countByStatus(studio.id),
  ]);
  const totalEnquiries = Object.values(statusCounts).reduce(
    (sum, count) => sum + (count ?? 0),
    0,
  );
  const memberOptions = members.map(({ id, name }) => ({ id, name }));
  const quoteSettings = getQuoteSettings(studio);

  const quoteTemplates = studio.quoteTemplates ?? [];

  // Every quotation per enquiry, newest first.
  const quotes = new Map<string, EnquiryQuoteSummary[]>();
  for (const quote of await studioQuotationDal.listForEnquiries(
    studio.id,
    enquiries.map((enquiry) => enquiry.id),
  )) {
    if (!quote.enquiryId) continue;
    quotes.set(quote.enquiryId, [
      ...(quotes.get(quote.enquiryId) ?? []),
      {
        id: quote.id,
        token: quote.token,
        number: quote.number,
        total: quotationTotals(quote).total,
        status: quote.status,
        revision: quote.revision ?? 1,
        createdAt: quote.createdAt,
        items: quote.items.map(({ description, quantity, unitPrice }) => ({
          description,
          quantity,
          unitPrice,
        })),
        discount: quote.discount,
        taxPercent: quote.taxPercent,
      },
    ]);
  }
  const memberNames = new Map(members.map((m) => [m.id, m.name]));

  const counts = Object.fromEntries(
    enquiryStatusValues.map((value) => [value, statusCounts[value] ?? 0]),
  ) as Record<(typeof enquiryStatusValues)[number], number>;
  const openCount = counts.new + counts.proposal_sent + counts.following_up;

  const addButton = (
    <EnquirySheet
      members={memberOptions}
      trigger={
        <Button>
          <Plus />
          Add enquiry
        </Button>
      }
    />
  );

  return (
    <>
      <StudioPageHeader
        title="Enquiries"
        subtitle={`${openCount} open lead${openCount === 1 ? "" : "s"} · ${counts.booked} booked so far`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {availabilityToggle}
            {addButton}
          </div>
        }
      />

      {tabs}
      {pausedNotice}

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {enquiryStatusValues.map((value) => {
          const active = status === value;
          const href = active
            ? "/studio/enquiries"
            : `/studio/enquiries?status=${value}`;

          return (
            <Link
              key={value}
              href={href as Route}
              scroll={false}
              className={cn(
                "rounded-xl border bg-white px-4 py-3 transition-colors",
                active
                  ? "border-primary ring-1 ring-primary"
                  : "border-slate-200 hover:border-slate-300",
              )}
            >
              <span className="flex items-center gap-2 text-xs text-muted-foreground">
                <span
                  className={cn(
                    "size-2 rounded-full",
                    enquiryStatusStyles[value].dot,
                  )}
                />
                {enquiryStatusLabels[value]}
              </span>
              <span className="mt-1 block text-xl font-semibold tabular-nums">
                {counts[value]}
              </span>
            </Link>
          );
        })}
      </div>

      <StudioFilters
        placeholder="Search name, phone, venue…"
        selects={[
          {
            param: "status",
            allLabel: "All statuses",
            options: toOptions(enquiryStatusLabels),
          },
          {
            param: "source",
            allLabel: "All sources",
            options: toOptions(enquirySourceLabels),
          },
          {
            param: "assignedTo",
            allLabel: "Anyone",
            options: [
              { value: "unassigned", label: "Unassigned" },
              ...members.map((m) => ({ value: m.id, label: m.name })),
            ],
          },
        ]}
      />

      {enquiries.length === 0 ? (
        <EmptyState
          className="rounded-xl border border-dashed border-slate-300 bg-white"
          icon={Inbox}
          title={totalEnquiries ? "Nothing matches" : "No enquiries yet"}
          description={
            totalEnquiries
              ? "Try a different search or clear the filters."
              : "Log every lead from calls, Instagram DMs, referrals and your P4U profile. Send a quick quote, follow up, and book."
          }
          action={totalEnquiries ? undefined : addButton}
        />
      ) : (
        <TableShell>
          <thead>
            <tr>
              <Th>Received</Th>
              <Th>Client</Th>
              <Th>Shoot</Th>
              <Th>Source</Th>
              <Th className="text-right">Quote</Th>
              <Th>Follow-up</Th>
              <Th>Assigned</Th>
              <Th>Status</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {enquiries.map((enquiry) => (
              <EnquiryTableRow
                key={enquiry.id}
                enquiry={enquiry}
                assignedName={
                  enquiry.assignedTo
                    ? (memberNames.get(enquiry.assignedTo) ?? null)
                    : null
                }
                members={memberOptions}
                quotes={quotes.get(enquiry.id) ?? []}
                quoteSettings={quoteSettings}
                quoteTemplates={quoteTemplates}
                studioName={studio.name}
              />
            ))}
          </tbody>
        </TableShell>
      )}
      <ShowMoreLink
        pathname="/studio/enquiries"
        params={params}
        limit={limit}
        shown={enquiries.length}
      />
    </>
  );
}
