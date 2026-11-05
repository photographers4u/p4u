import {
  ArrowLeft,
  ArrowRight,
  CalendarPlus,
  Clock,
  Inbox,
  Mail,
  MapPin,
  MessageCircle,
  Pencil,
  Phone,
  Plus,
  UserPlus,
} from "lucide-react";
import type { Metadata, Route } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DeliveryProjectCard } from "@/components/deliveries/delivery-actions";
import { CrewPicker } from "@/components/studio/crew-picker";
import { DeleteTransactionButton } from "@/components/studio/delete-transaction-button";
import { EventSheet } from "@/components/studio/event-sheet";
import { PortalLinkCard } from "@/components/studio/portal-link-card";
import {
  DeleteEventButton,
  DeleteProjectButton,
} from "@/components/studio/project-actions";
import { ProjectSheet } from "@/components/studio/project-sheet";
import {
  EmptyState,
  Pill,
  StudioCard,
  StudioCardHeader,
  StudioPageHeader,
} from "@/components/studio/studio-ui";
import {
  TaskRowActions,
  TaskSheet,
  TaskStatusSelect,
} from "@/components/studio/task-sheet";
import { TransactionActions } from "@/components/studio/transaction-sheet";
import { Button } from "@/components/ui/button";
import {
  addDays,
  contractStatusLabels,
  contractStatusStyles,
  dateToKey,
  formatDay,
  formatInr,
  formatTimeRange,
  memberRoleLabels,
  paymentModeLabels,
  projectStatusLabels,
  projectStatusStyles,
  shootTypeLabels,
  taskTypeLabels,
  todayKey,
  transactionKindLabels,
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
  listTasks,
} from "@/server/services/studio-ops";

export const metadata: Metadata = { title: "Project" };

function whatsappHref(phone: string) {
  const digits = phone.replace(/\D/g, "");
  return `https://wa.me/${digits.length === 10 ? `91${digits}` : digits}`;
}

export default async function StudioProjectPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { user, studio } = await getStudioPageContext(await headers());
  const { id } = await params;
  const project = await getProject(user.id, id).catch(() => null);

  if (!project) notFound();

  const dateKeys = project.events.map((event) => dateToKey(event.date));
  const [members, sameDayEvents, finance, tasks, openRequests, delivery] =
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
      listTasks(studio.id, { projectId: project.id }),
      listClientRequests(studio.id, { status: "open" }).then((rows) =>
        rows.filter((row) => row.projectId === project.id),
      ),
      getDeliveryForProject(studio.id, project.id),
    ]);
  const balance = Math.max(
    0,
    (project.totalValue ?? 0) - finance.totals.received,
  );
  const projectOption = [{ id: project.id, name: project.name }];
  const memberOptions = members.map(({ id: memberId, name }) => ({
    id: memberId,
    name,
  }));
  const memberById = new Map(members.map((member) => [member.id, member]));
  const today = todayKey();

  /** memberId -> other events they already work on, per event day. */
  function busyFor(eventId: string, dateKey: string) {
    const busy: Record<string, string[]> = {};
    for (const other of sameDayEvents) {
      if (other.id === eventId || other.dateKey !== dateKey) continue;
      for (const crew of other.crew) {
        const label =
          other.projectId === project?.id
            ? other.name
            : `${other.projectName} (${other.name})`;
        busy[crew.memberId] = [...(busy[crew.memberId] ?? []), label];
      }
    }
    return busy;
  }

  const addEventButton = (
    <EventSheet
      projectId={project.id}
      trigger={
        <Button size="sm">
          <CalendarPlus />
          Add event
        </Button>
      }
    />
  );

  return (
    <>
      <Link
        href="/studio/projects"
        className="flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" />
        All projects
      </Link>

      <StudioPageHeader
        title={project.name}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <Pill className="bg-slate-100 text-slate-600 ring-slate-500/10">
              {shootTypeLabels[project.type]}
            </Pill>
            <Pill className={projectStatusStyles[project.status]}>
              {projectStatusLabels[project.status]}
            </Pill>
            <span>Client: {project.clientName}</span>
          </span>
        }
        actions={
          <>
            <ProjectSheet
              project={project}
              trigger={
                <Button variant="outline">
                  <Pencil />
                  Edit
                </Button>
              }
            />
            <DeleteProjectButton
              id={project.id}
              name={project.name}
              redirectTo="/studio/projects"
            />
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-6">
          <StudioCard>
            <StudioCardHeader
              title="Events & crew"
              subtitle={`${project.events.length} event${project.events.length === 1 ? "" : "s"}`}
              action={project.events.length > 0 && addEventButton}
            />
            {project.events.length === 0 ? (
              <EmptyState
                icon={CalendarPlus}
                title="No events yet"
                description="Add each function or shoot day, then assign crew to it."
                action={addEventButton}
              />
            ) : (
              <ul className="divide-y divide-slate-100 px-5 pt-3 pb-2">
                {project.events.map((event) => {
                  const key = dateToKey(event.date);
                  const isPast = key < today;
                  const open = Math.max(
                    0,
                    event.crewNeeded - event.crew.length,
                  );
                  const time = formatTimeRange(event.startTime, event.endTime);

                  return (
                    <li key={event.id} className="flex gap-4 py-4">
                      <div
                        className={cn(
                          "flex w-14 shrink-0 flex-col items-center rounded-xl border py-2 text-center",
                          isPast
                            ? "border-slate-200 text-slate-400"
                            : "border-primary/20 bg-primary/5 text-primary",
                        )}
                      >
                        <span className="text-[10px] font-semibold uppercase">
                          {formatDay(key, "short").split(" ")[1]}
                        </span>
                        <span className="text-xl font-semibold leading-none">
                          {Number(key.slice(8, 10))}
                        </span>
                      </div>
                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <p className="font-medium text-slate-950">
                              {event.name}
                            </p>
                            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                              <span>{formatDay(key, "long")}</span>
                              {time && (
                                <span className="flex items-center gap-1">
                                  <Clock className="size-3" />
                                  {time}
                                </span>
                              )}
                              {event.venue && (
                                <span className="flex items-center gap-1">
                                  <MapPin className="size-3" />
                                  {event.venue}
                                </span>
                              )}
                            </p>
                          </div>
                          <div className="flex items-center gap-1">
                            <CrewPicker
                              projectId={project.id}
                              event={event}
                              members={members}
                              busy={busyFor(event.id, key)}
                              trigger={
                                <Button variant="outline" size="sm">
                                  <UserPlus />
                                  Crew
                                </Button>
                              }
                            />
                            <EventSheet
                              projectId={project.id}
                              event={event}
                              trigger={
                                <Button
                                  variant="ghost"
                                  size="icon-sm"
                                  aria-label={`Edit ${event.name}`}
                                >
                                  <Pencil />
                                </Button>
                              }
                            />
                            <DeleteEventButton
                              projectId={project.id}
                              eventId={event.id}
                              name={event.name}
                            />
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {event.crew.map((crew) => (
                            <Pill
                              key={crew.memberId}
                              className="bg-white text-slate-700 ring-slate-200"
                            >
                              {memberById.get(crew.memberId)?.name ?? "Removed"}
                              <span className="text-muted-foreground">
                                · {memberRoleLabels[crew.role]}
                              </span>
                            </Pill>
                          ))}
                          {open > 0 && (
                            <Pill className="bg-amber-50 text-amber-700 ring-amber-600/15">
                              {open} slot{open === 1 ? "" : "s"} open
                            </Pill>
                          )}
                          {event.crewNeeded === 0 &&
                            event.crew.length === 0 && (
                              <span className="text-xs text-muted-foreground">
                                No crew needed
                              </span>
                            )}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </StudioCard>

          <StudioCard>
            <StudioCardHeader
              title="Deliverables"
              subtitle={`${tasks.filter((t) => t.status === "done").length} of ${tasks.length} done · visible on the client portal`}
              action={
                <TaskSheet
                  projects={projectOption}
                  members={memberOptions}
                  defaultProjectId={project.id}
                  trigger={
                    <Button size="sm" variant="outline">
                      <Plus />
                      Add
                    </Button>
                  }
                />
              }
            />
            {tasks.length === 0 ? (
              <p className="px-5 py-6 text-sm text-muted-foreground">
                Add the edits and deliverables you owe: photos, film, album…
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 px-5 pt-2 pb-3">
                {tasks.map((task) => (
                  <li
                    key={task.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium">{task.title}</p>
                      <p className="text-xs text-muted-foreground">
                        {taskTypeLabels[task.type]}
                        {task.assignedTo &&
                          ` · ${memberById.get(task.assignedTo)?.name ?? "—"}`}
                        {task.dueDate && ` · due ${formatDay(task.dueDate)}`}
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      <TaskStatusSelect task={task} />
                      <TaskRowActions
                        task={task}
                        projects={projectOption}
                        members={memberOptions}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </StudioCard>

          <StudioCard>
            <StudioCardHeader
              title="Payments & costs"
              subtitle={`${formatInr(finance.totals.received)} received · ${formatInr(finance.totals.payouts + finance.totals.expenses)} spent`}
            />
            <div className="flex flex-wrap gap-2 px-5 pt-3">
              <TransactionActions
                projects={projectOption}
                members={memberOptions}
                defaultProjectId={project.id}
                size="sm"
              />
            </div>
            {finance.transactions.length === 0 ? (
              <p className="px-5 py-6 text-sm text-muted-foreground">
                Record the advance when it comes in. Balance due updates on its
                own.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 px-5 pt-2 pb-3">
                {finance.transactions.map((row) => (
                  <li
                    key={row.id}
                    className="flex items-center justify-between gap-3 py-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium">
                        {transactionKindLabels[row.kind]}
                        {row.kind === "payout" &&
                          row.memberId &&
                          ` · ${memberById.get(row.memberId)?.name ?? "Removed"}`}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {formatDay(row.date)} · {paymentModeLabels[row.mode]}
                        {row.description && ` · ${row.description}`}
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      <span
                        className={cn(
                          "text-sm font-semibold tabular-nums",
                          row.kind === "payment"
                            ? "text-emerald-600"
                            : "text-slate-950",
                        )}
                      >
                        {row.kind === "payment" ? "+" : "−"}
                        {formatInr(row.amount)}
                      </span>
                      <DeleteTransactionButton id={row.id} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </StudioCard>
        </div>

        <div className="space-y-6">
          <StudioCard className="p-5">
            <h2 className="font-semibold">Client</h2>
            <p className="mt-2 font-medium">{project.clientName}</p>
            <div className="mt-3 space-y-2 text-sm">
              {project.clientPhone && (
                <div className="flex items-center justify-between gap-2">
                  <a
                    href={`tel:${project.clientPhone}`}
                    className="flex items-center gap-2 text-muted-foreground hover:text-foreground"
                  >
                    <Phone className="size-4" />
                    {project.clientPhone}
                  </a>
                  <Button asChild size="sm" variant="outline">
                    <a
                      href={whatsappHref(project.clientPhone)}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <MessageCircle />
                      WhatsApp
                    </a>
                  </Button>
                </div>
              )}
              {project.clientEmail && (
                <a
                  href={`mailto:${project.clientEmail}`}
                  className="flex items-center gap-2 text-muted-foreground hover:text-foreground"
                >
                  <Mail className="size-4" />
                  {project.clientEmail}
                </a>
              )}
              {!project.clientPhone && !project.clientEmail && (
                <p className="text-muted-foreground">No contact details yet.</p>
              )}
            </div>
          </StudioCard>

          <StudioCard className="divide-y divide-slate-100">
            <div className="space-y-2 p-5 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Package value</span>
                <span className="font-semibold tabular-nums">
                  {formatInr(project.totalValue)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Received</span>
                <span className="font-semibold text-emerald-600 tabular-nums">
                  {formatInr(finance.totals.received)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Balance due</span>
                <span
                  className={cn(
                    "font-semibold tabular-nums",
                    balance > 0 ? "text-amber-600" : "text-slate-950",
                  )}
                >
                  {formatInr(balance)}
                </span>
              </div>
            </div>
            <div className="flex items-center justify-between p-5">
              <span className="text-sm text-muted-foreground">Contract</span>
              <span
                className={cn(
                  "text-sm font-medium",
                  contractStatusStyles[project.contractStatus],
                )}
              >
                {contractStatusLabels[project.contractStatus]}
              </span>
            </div>
            {project.enquiryId && (
              <Link
                href={
                  `/studio/enquiries?q=${encodeURIComponent(project.clientName)}` as Route
                }
                className="flex items-center gap-2 p-5 text-sm text-primary hover:underline"
              >
                <Inbox className="size-4" />
                Booked from an enquiry
              </Link>
            )}
          </StudioCard>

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

          <PortalLinkCard
            projectId={project.id}
            token={project.portalToken ?? null}
            clientName={project.clientName}
            clientPhone={project.clientPhone}
            studioName={studio.name}
          />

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

          {project.notes && (
            <StudioCard className="p-5">
              <h2 className="font-semibold">Notes</h2>
              <p className="mt-2 whitespace-pre-line text-sm text-muted-foreground">
                {project.notes}
              </p>
            </StudioCard>
          )}
        </div>
      </div>
    </>
  );
}
