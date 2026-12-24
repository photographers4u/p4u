import {
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  Circle,
  Mail,
  MessageCircle,
  Pencil,
  Phone,
} from "lucide-react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import type * as React from "react";
import { DeliveryProjectCard } from "@/components/deliveries/delivery-actions";
import { DeleteProjectButton } from "@/components/studio/project-actions";
import { ProjectContractTab } from "@/components/studio/project-contract-tab";
import { ProjectDeliverablesTab } from "@/components/studio/project-deliverables-tab";
import { ProjectPaymentsTab } from "@/components/studio/project-payments-tab";
import { ProjectQuoteTab } from "@/components/studio/project-quote-tab";
import { ProjectSheet } from "@/components/studio/project-sheet";
import { ProjectTeamTab } from "@/components/studio/project-team-tab";
import { ProjectWhatsappGroupField } from "@/components/studio/project-whatsapp-group-field";
import { RequestReviewButton } from "@/components/studio/review-actions";
import { ScheduleEditor } from "@/components/studio/schedule-editor";
import { LinkTabs, Pill, StudioCard } from "@/components/studio/studio-ui";
import { Button } from "@/components/ui/button";
import { formatPhoneNumber, normalizePhoneNumber } from "@/lib/phone";
import type { SearchParamsRecord } from "@/lib/search-params";
import {
  addDays,
  DEFAULT_INVOICE_SETTINGS,
  DEFAULT_PAYMENT_MODES,
  DEFAULT_SPLIT_TEMPLATE,
  dateToKey,
  formatDay,
  formatInr,
  isMemberActive,
  projectGrandTotal,
  projectStatusLabels,
  projectStatusStyles,
  shootTypeLabels,
  todayKey,
} from "@/lib/studio";
import { hasPaymentDetails } from "@/lib/studio-invoice";
import { cn } from "@/lib/utils";
import { getProjectReview } from "@/server/services/reviews";
import {
  getProject,
  getScheduledEvents,
  getStudioPageContext,
  listMembers,
} from "@/server/services/studio";
import { getDeliveryForProject } from "@/server/services/studio-delivery";
import { listInvoices } from "@/server/services/studio-invoices";
import {
  getProjectFinance,
  listClientRequests,
} from "@/server/services/studio-ops";

export const metadata: Metadata = { title: "Project" };

const PROJECT_TABS = [
  { value: "overview", label: "Overview" },
  { value: "schedule", label: "Schedule" },
  { value: "quote", label: "Quote" },
  { value: "deliverables", label: "Deliverables" },
  { value: "payments", label: "Payments" },
  { value: "team", label: "Team" },
  { value: "contract", label: "Contract" },
] as const;

type ProjectTab = (typeof PROJECT_TABS)[number]["value"];

function whatsappHref(phone: string) {
  const digits = phone.replace(/\D/g, "");
  return `https://wa.me/${digits.length === 10 ? `91${digits}` : digits}`;
}

export default async function StudioProjectPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<SearchParamsRecord>;
}) {
  const { user, studio } = await getStudioPageContext(await headers());
  const { id } = await params;
  const query = await searchParams;
  const tab: ProjectTab =
    PROJECT_TABS.find((t) => t.value === query.tab)?.value ?? "overview";
  const found = await getProject(user.id, id).catch(() => null);

  if (!found) notFound();
  const project = found;

  const dateKeys = project.events.map((event) => dateToKey(event.date));
  const [
    members,
    sameDayEvents,
    finance,
    openRequests,
    delivery,
    invoices,
    review,
  ] = await Promise.all([
    listMembers(user.id),
    dateKeys.length
      ? getScheduledEvents(
          studio.id,
          dateKeys[0],
          addDays(dateKeys[dateKeys.length - 1], 1),
        )
      : Promise.resolve([]),
    getProjectFinance(studio.id, project.id),
    listClientRequests(studio.id, { status: "open" }).then((rows) =>
      rows.filter((row) => row.projectId === project.id),
    ),
    getDeliveryForProject(studio.id, project.id),
    tab === "payments"
      ? listInvoices(studio.id, { projectId: project.id })
      : Promise.resolve([]),
    getProjectReview(studio.id, project.id),
  ]);
  const projectOption = [{ id: project.id, name: project.name }];
  const memberOptions = members.map(({ id: memberId, name }) => ({
    id: memberId,
    name,
  }));
  const basePath = `/studio/projects/${project.id}`;

  /** memberId -> other events they already work on, per event day. */
  function busyFor(eventId: string, dateKey: string) {
    const busy: Record<string, string[]> = {};
    for (const other of sameDayEvents) {
      if (other.id === eventId || other.dateKey !== dateKey) continue;
      for (const crew of other.crew) {
        const label =
          other.projectId === project.id
            ? other.name
            : `${other.projectName} (${other.name})`;
        busy[crew.memberId] = [...(busy[crew.memberId] ?? []), label];
      }
    }
    return busy;
  }

  const today = todayKey();
  const nextEvent =
    project.events.find((event) => dateToKey(event.date) >= today) ?? null;
  const grandTotal = projectGrandTotal(project);
  const invoiceSettings = studio.invoiceSettings ?? DEFAULT_INVOICE_SETTINGS;
  const balance = Math.max(0, grandTotal - finance.totals.received);
  const deliverableCount = project.deliverables?.length ?? 0;
  const splitCount = project.paymentSplits?.length ?? 0;
  const teamCount = project.clientTeam?.length ?? 0;

  /** What's filled in so far; each step opens its tab. */
  const setupSteps = [
    {
      tab: "schedule",
      label: "Events & crew",
      done: project.events.length > 0,
      detail: project.events.length
        ? `${project.events.length} event${project.events.length === 1 ? "" : "s"}${nextEvent ? ` · next ${formatDay(nextEvent.date, "short")}` : ""}`
        : "Add the shoot days (haldi, wedding, reception…)",
      cta: "Add",
    },
    {
      tab: "quote",
      label: "Quote",
      done: Boolean(project.quoteDocument),
      detail: project.quoteDocument
        ? "Attached for the client"
        : "Attach the quote you shared (optional)",
      cta: "Attach",
    },
    {
      tab: "deliverables",
      label: "Deliverables",
      done: deliverableCount > 0,
      detail: deliverableCount
        ? `${deliverableCount} item${deliverableCount === 1 ? "" : "s"} promised`
        : "Pick a package or list what you'll deliver",
      cta: "Add",
    },
    {
      tab: "payments",
      label: "Payments",
      done: Boolean(project.totalValue) && splitCount > 0,
      detail: project.totalValue
        ? `${formatInr(finance.totals.received)} of ${formatInr(grandTotal)} received${splitCount ? ` · ${splitCount} instalments` : " · no plan yet"}`
        : "Set the package value and payment plan",
      cta: "Set up",
    },
    {
      tab: "team",
      label: "Team",
      done: teamCount > 0,
      detail: teamCount
        ? `${teamCount} shown to the client`
        : "Who the client will meet (optional)",
      cta: "Add",
    },
    {
      tab: "contract",
      label: "Contract",
      done: Boolean(project.contractSignature),
      detail: project.contractSignature
        ? `Signed by ${project.contractSignature.name}`
        : "Share for the client to sign",
      cta: "Share",
    },
  ] as const;
  const doneSteps = setupSteps.filter((step) => step.done).length;

  const editButton = (
    <ProjectSheet
      project={project}
      trigger={
        <Button variant="outline" size="sm">
          <Pencil />
          Edit
        </Button>
      }
    />
  );

  const clientPhone = project.clientPhone
    ? normalizePhoneNumber(project.clientPhone)
    : null;

  function renderTab() {
    switch (tab) {
      case "quote":
        return (
          <ProjectQuoteTab
            projectId={project.id}
            document={project.quoteDocument ?? null}
            visible={project.quoteVisible !== false}
            nextHref={`${basePath}?tab=deliverables`}
          />
        );

      case "schedule":
        return (
          <ScheduleEditor
            projectId={project.id}
            events={project.events}
            members={members}
            busy={Object.fromEntries(
              project.events.map((event) => [
                event.id,
                busyFor(event.id, dateToKey(event.date)),
              ]),
            )}
            nextHref={`${basePath}?tab=quote`}
          />
        );

      case "deliverables":
        return (
          <ProjectDeliverablesTab
            projectId={project.id}
            items={project.deliverables ?? []}
            packages={(studio.packages ?? []).map((pkg) => ({
              name: pkg.name,
              items: pkg.deliverables.map(({ type, quantity, edit }) => ({
                type,
                quantity,
                edit,
              })),
            }))}
            nextHref={`${basePath}?tab=payments`}
          >
            <div className="max-w-md">
              <DeliveryProjectCard
                projectId={project.id}
                delivery={
                  delivery
                    ? {
                        id: delivery.id,
                        slug: delivery.slug,
                        status: delivery.status,
                      }
                    : null
                }
              />
            </div>
          </ProjectDeliverablesTab>
        );

      case "contract":
        return (
          <ProjectContractTab
            projectId={project.id}
            visible={project.contractVisible !== false}
            requireSignature={project.contractRequireSignature === true}
            terms={project.contractTerms ?? null}
            signature={project.contractSignature ?? null}
            pin={project.portalPin ?? null}
            portalToken={project.portalToken ?? null}
            clientName={project.clientName}
            clientPhone={project.clientPhone}
            studioName={studio.name}
            contractTemplate={studio.contractTemplate ?? null}
            nextHref={basePath}
            status={project.contractStatus}
            sentAt={project.contractSentAt ?? null}
            viewedAt={project.contractViewedAt ?? null}
            clientEmail={project.clientEmail}
          />
        );

      case "team":
        return (
          <ProjectTeamTab
            projectId={project.id}
            team={project.clientTeam ?? []}
            members={members
              .filter(isMemberActive)
              .map(({ id: memberId, name, role }) => ({
                id: memberId,
                name,
                role,
              }))}
            nextHref={`${basePath}?tab=contract`}
          />
        );

      case "payments":
        return (
          <ProjectPaymentsTab
            projectId={project.id}
            totalValue={project.totalValue}
            taxPercent={project.taxPercent ?? 0}
            visible={project.paymentsVisible !== false}
            splits={project.paymentSplits ?? []}
            received={finance.totals.received}
            payments={finance.transactions.filter(
              (row) => row.kind === "payment",
            )}
            firstEventDate={dateKeys[0] ?? null}
            template={studio.paymentSettings?.splits ?? DEFAULT_SPLIT_TEMPLATE}
            paymentModes={
              studio.paymentSettings?.modes ?? DEFAULT_PAYMENT_MODES
            }
            projectOption={projectOption}
            memberOptions={memberOptions}
            nextHref={`${basePath}?tab=team`}
            invoicing={{
              projectName: project.name,
              studioName: studio.name,
              invoices,
              dueIn: invoiceSettings.dueIn,
              paymentDetails: {
                ready: hasPaymentDetails(invoiceSettings),
                upiId: invoiceSettings.upiId ?? null,
                upiName: invoiceSettings.upiName ?? null,
                upiQrUrl: invoiceSettings.upiQrUrl ?? null,
                bankDetails: invoiceSettings.bankDetails ?? null,
              },
            }}
          />
        );

      default:
        return (
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <SummaryStat label="Package value">
                {project.totalValue ? formatInr(grandTotal) : "Not set"}
              </SummaryStat>
              <SummaryStat label="Received" tone="text-emerald-600">
                {formatInr(finance.totals.received)}
              </SummaryStat>
              <SummaryStat
                label="Balance due"
                tone={balance > 0 ? "text-amber-600" : undefined}
              >
                {formatInr(balance)}
              </SummaryStat>
              <SummaryStat label="Next event">
                {nextEvent ? (
                  <>
                    {formatDay(nextEvent.date, "short")}
                    <span className="block truncate text-xs font-normal text-muted-foreground">
                      {nextEvent.name}
                    </span>
                  </>
                ) : (
                  "No date yet"
                )}
              </SummaryStat>
            </div>

            <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
              <StudioCard className="space-y-4 p-5">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h2 className="font-semibold text-slate-950">
                      {project.clientName}
                    </h2>
                    <p className="text-sm text-muted-foreground">
                      {shootTypeLabels[project.type]}
                    </p>
                  </div>
                  {editButton}
                </div>
                <div className="flex flex-wrap gap-2">
                  {project.clientPhone && (
                    <>
                      <Button asChild variant="outline" size="sm">
                        <a href={`tel:${clientPhone ?? project.clientPhone}`}>
                          <Phone />
                          {clientPhone
                            ? formatPhoneNumber(clientPhone)
                            : project.clientPhone}
                        </a>
                      </Button>
                      <Button
                        asChild
                        size="sm"
                        className="bg-emerald-600 text-white hover:bg-emerald-700"
                      >
                        <a
                          href={whatsappHref(project.clientPhone)}
                          target="_blank"
                          rel="noreferrer"
                        >
                          <MessageCircle />
                          WhatsApp
                        </a>
                      </Button>
                    </>
                  )}
                  {project.clientEmail && (
                    <Button asChild variant="outline" size="sm">
                      <a href={`mailto:${project.clientEmail}`}>
                        <Mail />
                        Email
                      </a>
                    </Button>
                  )}
                  {!project.clientPhone && !project.clientEmail && (
                    <p className="text-sm text-muted-foreground">
                      No contact details yet.
                    </p>
                  )}
                </div>
                <ProjectWhatsappGroupField
                  projectId={project.id}
                  url={project.whatsappGroupUrl ?? null}
                />
                {project.notes && (
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      Notes
                    </p>
                    <p className="mt-1 whitespace-pre-line text-sm text-slate-700">
                      {project.notes}
                    </p>
                  </div>
                )}
              </StudioCard>

              <StudioCard className="p-5">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="font-semibold text-slate-950">
                    Project setup
                  </h2>
                  <span className="text-xs text-muted-foreground">
                    {doneSteps} of {setupSteps.length} done
                  </span>
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-emerald-500 transition-all"
                    style={{
                      width: `${(doneSteps / setupSteps.length) * 100}%`,
                    }}
                  />
                </div>
                <ul className="mt-4 divide-y divide-slate-100">
                  {setupSteps.map((step) => (
                    <li key={step.tab}>
                      <Link
                        href={`${basePath}?tab=${step.tab}`}
                        className="group flex items-center gap-3 py-2.5"
                      >
                        {step.done ? (
                          <CheckCircle2 className="size-5 shrink-0 text-emerald-500" />
                        ) : (
                          <Circle className="size-5 shrink-0 text-slate-300" />
                        )}
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-medium text-slate-900">
                            {step.label}
                          </span>
                          <span className="block truncate text-xs text-muted-foreground">
                            {step.detail}
                          </span>
                        </span>
                        <span className="text-xs font-medium text-primary opacity-70 group-hover:opacity-100">
                          {step.done ? "View" : step.cta}
                        </span>
                        <ArrowRight className="size-3.5 text-slate-400 group-hover:text-primary" />
                      </Link>
                    </li>
                  ))}
                </ul>
              </StudioCard>
            </div>

            {openRequests.length > 0 && (
              <Link href="/studio/requests" className="block">
                <StudioCard className="flex items-center justify-between border-primary/30 bg-primary/5 p-4 text-sm">
                  <span className="font-medium text-primary">
                    {openRequests.length} open client request
                    {openRequests.length === 1 ? "" : "s"}
                  </span>
                  <ArrowRight className="size-4 text-primary" />
                </StudioCard>
              </Link>
            )}
          </div>
        );
    }
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <Link
            href="/studio/projects"
            className="flex shrink-0 items-center gap-0.5 text-sm text-muted-foreground hover:text-foreground"
          >
            <ChevronLeft className="size-4" />
            Projects
          </Link>
          <h1 className="truncate text-2xl font-semibold tracking-tight text-slate-950">
            {project.name}
          </h1>
          <Pill
            className={cn(
              "shrink-0 max-sm:hidden",
              projectStatusStyles[project.status],
            )}
          >
            {projectStatusLabels[project.status]}
          </Pill>
        </div>
        <div className="flex items-center gap-2">
          {project.status !== "active" || review ? (
            <RequestReviewButton
              projectId={project.id}
              clientName={project.clientName}
              clientPhone={clientPhone}
              studioName={studio.name}
              existing={
                review
                  ? { path: `/review/${review.token}`, status: review.status }
                  : null
              }
            />
          ) : null}
          {editButton}
          <DeleteProjectButton
            id={project.id}
            name={project.name}
            redirectTo="/studio/projects"
          />
        </div>
      </div>

      <LinkTabs
        tabs={PROJECT_TABS.map((t) => ({
          label: t.label,
          href:
            t.value === "overview" ? basePath : `${basePath}?tab=${t.value}`,
          active: t.value === tab,
        }))}
      />

      {renderTab()}
    </>
  );
}

function SummaryStat({
  label,
  tone,
  children,
}: {
  label: string;
  tone?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <div
        className={cn(
          "mt-1 text-lg font-semibold tabular-nums text-slate-950",
          tone,
        )}
      >
        {children}
      </div>
    </div>
  );
}
