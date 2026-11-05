import { Inbox, Plus } from "lucide-react";
import type { Metadata, Route } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import {
  EnquiryRowActions,
  EnquiryStatusSelect,
} from "@/components/studio/enquiry-row-actions";
import { EnquirySheet } from "@/components/studio/enquiry-sheet";
import { LandingPageEditor } from "@/components/studio/landing-page-editor";
import { LeadAnalytics } from "@/components/studio/lead-analytics";
import { StudioFilters } from "@/components/studio/studio-filters";
import {
  EmptyState,
  LinkTabs,
  Pill,
  StudioPageHeader,
  TableShell,
  Td,
  Th,
} from "@/components/studio/studio-ui";
import { Button } from "@/components/ui/button";
import type { SearchParamsRecord } from "@/lib/search-params";
import {
  enquiryChannelLabels,
  enquirySourceLabels,
  enquiryStatusLabels,
  enquiryStatusStyles,
  formatDay,
  formatInr,
  shootTypeLabels,
  toOptions,
} from "@/lib/studio";
import { cn } from "@/lib/utils";
import {
  getStudioPageContext,
  listEnquiries,
  listMembers,
} from "@/server/services/studio";
import {
  analyticsRangeValues,
  ensureLandingPage,
  getLeadAnalytics,
} from "@/server/services/studio-leads";
import { enquirySourceValues, enquiryStatusValues } from "@/zod/schema/studio";

export const metadata: Metadata = { title: "Enquiries" };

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
  const tab =
    params.tab === "landing" || params.tab === "analytics"
      ? params.tab
      : "enquiries";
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
        />
        {tabs}
        <LandingPageEditor page={page} studioName={studio.name} />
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
        />
        {tabs}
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

  const [members, enquiries, allEnquiries] = await Promise.all([
    listMembers(user.id),
    listEnquiries(user.id, { q, status, source, assignedTo }),
    listEnquiries(user.id, {}),
  ]);
  const memberOptions = members.map(({ id, name }) => ({ id, name }));
  const memberNames = new Map(members.map((m) => [m.id, m.name]));

  const counts = Object.fromEntries(
    enquiryStatusValues.map((value) => [
      value,
      allEnquiries.filter((enquiry) => enquiry.status === value).length,
    ]),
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
        actions={addButton}
      />

      {tabs}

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
          title={allEnquiries.length ? "Nothing matches" : "No enquiries yet"}
          description={
            allEnquiries.length
              ? "Try a different search or clear the filters."
              : "Log every lead from calls, Instagram DMs, referrals and your P4U profile, then book them in one click."
          }
          action={allEnquiries.length ? undefined : addButton}
        />
      ) : (
        <TableShell>
          <thead>
            <tr>
              <Th>Received</Th>
              <Th>Client</Th>
              <Th>Shoot</Th>
              <Th>Source</Th>
              <Th className="text-right">Budget</Th>
              <Th>Assigned</Th>
              <Th>Status</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {enquiries.map((enquiry) => (
              <tr key={enquiry.id} className="hover:bg-slate-50/60">
                <Td className="whitespace-nowrap text-muted-foreground">
                  {formatDay(enquiry.receivedAt, "short")}
                </Td>
                <Td>
                  <div className="font-medium text-slate-950">
                    {enquiry.name}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {enquiry.contact}
                  </div>
                </Td>
                <Td>
                  <div>
                    {enquiry.shootType
                      ? shootTypeLabels[enquiry.shootType]
                      : "—"}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {[
                      enquiry.eventDate && formatDay(enquiry.eventDate),
                      enquiry.venue,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </div>
                </Td>
                <Td>
                  <div className="text-muted-foreground">
                    {enquirySourceLabels[enquiry.source]}
                  </div>
                  {(enquiry.channel && enquiry.channel !== "manual") ||
                  enquiry.campaign ? (
                    <div className="mt-0.5 flex flex-wrap gap-1">
                      {enquiry.channel && enquiry.channel !== "manual" && (
                        <Pill className="bg-primary/5 px-1.5 text-[10px] text-primary ring-primary/15">
                          {enquiryChannelLabels[enquiry.channel]}
                        </Pill>
                      )}
                      {enquiry.campaign && (
                        <Pill className="bg-slate-100 px-1.5 text-[10px] text-slate-600 ring-slate-500/10">
                          #{enquiry.campaign}
                        </Pill>
                      )}
                    </div>
                  ) : null}
                </Td>
                <Td className="text-right tabular-nums">
                  {formatInr(enquiry.budget)}
                </Td>
                <Td className="text-muted-foreground">
                  {enquiry.assignedTo
                    ? (memberNames.get(enquiry.assignedTo) ?? "—")
                    : "—"}
                </Td>
                <Td>
                  <EnquiryStatusSelect enquiry={enquiry} />
                </Td>
                <Td>
                  <EnquiryRowActions
                    enquiry={enquiry}
                    members={memberOptions}
                  />
                </Td>
              </tr>
            ))}
          </tbody>
        </TableShell>
      )}
    </>
  );
}
