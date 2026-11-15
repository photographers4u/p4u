import {
  ArrowRight,
  CalendarDays,
  ChevronLeft,
  type LucideIcon,
  Mail,
  MessageCircle,
  Palette,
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
import { ScheduleEditor } from "@/components/studio/schedule-editor";
import {
  EmptyState,
  LinkTabs,
  Pill,
  StudioCard,
} from "@/components/studio/studio-ui";
import { Button } from "@/components/ui/button";
import { formatPhoneNumber, normalizePhoneNumber } from "@/lib/phone";
import type { SearchParamsRecord } from "@/lib/search-params";
import {
  addDays,
  DEFAULT_PAYMENT_MODES,
  DEFAULT_SPLIT_TEMPLATE,
  dateToKey,
  isMemberActive,
  projectStatusLabels,
  projectStatusStyles,
  shootTypeLabels,
  todayKey,
} from "@/lib/studio";
import { cn } from "@/lib/utils";
import {
  getProject,
  getScheduledEvents,
  getStudioPageContext,
  listMembers,
} from "@/server/services/studio";
import { getDeliveryForProject } from "@/server/services/studio-delivery";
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
  { value: "moodboard", label: "Moodboard" },
  { value: "calendar", label: "Calendar" },
] as const;

type ProjectTab = (typeof PROJECT_TABS)[number]["value"];

/** Tabs that don't have their features yet. */
const COMING_SOON: Partial<
  Record<ProjectTab, { icon: LucideIcon; description: string }>
> = {
  moodboard: {
    icon: Palette,
    description: "Collect references and ideas with your client.",
  },
  calendar: {
    icon: CalendarDays,
    description: "Every date for this project on one calendar.",
  },
};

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
  const [members, sameDayEvents, finance, openRequests, delivery] =
    await Promise.all([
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
    ]);
  const projectOption = [{ id: project.id, name: project.name }];
  const memberOptions = members.map(({ id: memberId, name }) => ({
    id: memberId,
    name,
  }));
  const _memberById = new Map(members.map((member) => [member.id, member]));
  const _today = todayKey();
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
    const soon = COMING_SOON[tab];
    if (soon) {
      const label = PROJECT_TABS.find((t) => t.value === tab)?.label ?? "";
      return (
        <StudioCard>
          <EmptyState
            icon={soon.icon}
            title={`${label} is coming soon`}
            description={soon.description}
          />
        </StudioCard>
      );
    }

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
            nextHref={`${basePath}?tab=moodboard`}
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
          />
        );

      default:
        return (
          <div>
            <div className="min-w-0 space-y-6">
              <StudioCard className="p-5 sm:p-6">
                <div className="flex items-start justify-between gap-4">
                  <h2 className="font-semibold text-slate-950">
                    Project overview
                  </h2>
                  {editButton}
                </div>
                <dl className="mt-5 grid gap-x-6 gap-y-5 sm:grid-cols-2">
                  <OverviewField label="Project name">
                    {project.name}
                  </OverviewField>
                  <OverviewField label="Client name">
                    {project.clientName}
                  </OverviewField>
                  <OverviewField label="Project type">
                    {shootTypeLabels[project.type]}
                  </OverviewField>
                  <OverviewField label="Client WhatsApp">
                    {project.clientPhone && (
                      <span className="flex flex-wrap items-center gap-3">
                        <a
                          href={`tel:${clientPhone ?? project.clientPhone}`}
                          className="flex items-center gap-1.5 hover:text-primary"
                        >
                          <Phone className="size-3.5 text-muted-foreground" />
                          {clientPhone
                            ? formatPhoneNumber(clientPhone)
                            : project.clientPhone}
                        </a>
                        <a
                          href={whatsappHref(project.clientPhone)}
                          target="_blank"
                          rel="noreferrer"
                          className="flex items-center gap-1 text-xs font-medium text-emerald-600 hover:underline"
                        >
                          <MessageCircle className="size-3.5" />
                          Chat
                        </a>
                      </span>
                    )}
                  </OverviewField>
                  <OverviewField label="Client email">
                    {project.clientEmail && (
                      <a
                        href={`mailto:${project.clientEmail}`}
                        className="flex items-center gap-1.5 hover:text-primary"
                      >
                        <Mail className="size-3.5 text-muted-foreground" />
                        {project.clientEmail}
                      </a>
                    )}
                  </OverviewField>
                  <ProjectWhatsappGroupField
                    projectId={project.id}
                    url={project.whatsappGroupUrl ?? null}
                  />
                  <OverviewField label="Status">
                    <Pill className={projectStatusStyles[project.status]}>
                      {projectStatusLabels[project.status]}
                    </Pill>
                  </OverviewField>
                  {project.notes && (
                    <OverviewField label="Notes" className="sm:col-span-2">
                      <span className="whitespace-pre-line font-normal text-slate-700">
                        {project.notes}
                      </span>
                    </OverviewField>
                  )}
                </dl>
              </StudioCard>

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

function OverviewField({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={className}>
      <dt className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
        {label}
      </dt>
      <dd className="mt-1.5 flex min-h-10 items-center rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-2 text-sm font-medium text-slate-900">
        {children || <span className="font-normal text-slate-400">—</span>}
      </dd>
    </div>
  );
}
