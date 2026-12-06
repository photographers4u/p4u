import { Film, Plus } from "lucide-react";
import type { Metadata, Route } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { StudioFilters } from "@/components/studio/studio-filters";
import {
  EmptyState,
  LinkTabs,
  StudioPageHeader,
  TableShell,
  Td,
  Th,
} from "@/components/studio/studio-ui";
import {
  TaskRowActions,
  TaskSheet,
  TaskStatusSelect,
} from "@/components/studio/task-sheet";
import { Button } from "@/components/ui/button";
import type { SearchParamsRecord } from "@/lib/search-params";
import {
  dateToKey,
  formatDay,
  taskPriorityLabels,
  taskPriorityStyles,
  taskStatusLabels,
  taskTypeLabels,
  todayKey,
  toOptions,
} from "@/lib/studio";
import { studioCan } from "@/lib/studio-permissions";
import { cn } from "@/lib/utils";
import {
  getStudioPageContext,
  listMembers,
  listProjects,
} from "@/server/services/studio";
import { listTasks } from "@/server/services/studio-ops";
import { taskStatusValues, taskTypeValues } from "@/zod/schema/studio";

export const metadata: Metadata = { title: "Post production" };

const VIEWS = {
  active: "Active",
  overdue: "Overdue",
  done: "Delivered",
  all: "All",
} as const;
type View = keyof typeof VIEWS;

export default async function StudioPostProductionPage({
  searchParams,
}: {
  searchParams: Promise<SearchParamsRecord>;
}) {
  const { user, studio, access } = await getStudioPageContext(
    await headers(),
    "production.manage",
  );
  const canOpenProjects = studioCan(access.role, "studio.manage");
  const params = await searchParams;
  const view = (
    Object.keys(VIEWS).includes(String(params.view)) ? params.view : "active"
  ) as View;
  const str = (key: string) =>
    typeof params[key] === "string" ? (params[key] as string) : undefined;

  const [members, { projects }, everything, allTasks] = await Promise.all([
    listMembers(user.id),
    listProjects(user.id, {}),
    listTasks(studio.id, {}),
    listTasks(studio.id, {
      q: str("q"),
      status: taskStatusValues.find((v) => v === params.status),
      type: taskTypeValues.find((v) => v === params.type),
      assignedTo: str("assignedTo"),
      projectId: str("projectId"),
    }),
  ]);

  const today = todayKey();
  const isOverdue = (task: (typeof allTasks)[number]) =>
    task.status !== "done" && !!task.dueDate && dateToKey(task.dueDate) < today;

  const counts = {
    active: allTasks.filter((t) => t.status !== "done").length,
    overdue: allTasks.filter(isOverdue).length,
    done: allTasks.filter((t) => t.status === "done").length,
    all: allTasks.length,
  };
  const tasks = allTasks
    .filter((task) =>
      view === "active"
        ? task.status !== "done"
        : view === "overdue"
          ? isOverdue(task)
          : view === "done"
            ? task.status === "done"
            : true,
    )
    .sort((a, b) => {
      // Soonest due first; undated work after dated work.
      if (view === "done") return 0;
      const ad = a.dueDate ? a.dueDate.getTime() : Number.POSITIVE_INFINITY;
      const bd = b.dueDate ? b.dueDate.getTime() : Number.POSITIVE_INFINITY;
      return ad - bd;
    });

  const projectOptions = projects
    .filter((p) => p.status !== "archived")
    .map(({ id, name }) => ({ id, name }));
  const memberOptions = members.map(({ id, name }) => ({ id, name }));
  const projectName = new Map(projects.map((p) => [p.id, p.name]));
  const memberName = new Map(members.map((m) => [m.id, m.name]));
  const statusCount = (status: string) =>
    everything.filter((t) => t.status === status).length;

  const addButton = (
    <TaskSheet
      projects={projectOptions}
      members={memberOptions}
      trigger={
        <Button>
          <Plus />
          Add task
        </Button>
      }
    />
  );
  const keepParams = (nextView: View) => {
    const next = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (typeof value === "string" && key !== "view") next.set(key, value);
    }
    next.set("view", nextView);
    return `/studio/post-production?${next}`;
  };

  return (
    <>
      <StudioPageHeader
        title="Post production"
        subtitle="Every deliverable and editing job across your projects."
        actions={addButton}
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {(
          [
            ["not_started", "bg-slate-50 text-slate-700"],
            ["in_progress", "bg-amber-50 text-amber-700"],
            ["review", "bg-blue-50 text-blue-700"],
            ["done", "bg-emerald-50 text-emerald-700"],
          ] as const
        ).map(([status, tone]) => (
          <Link
            key={status}
            href={
              `/studio/post-production?view=${status === "done" ? "done" : "active"}&status=${status}` as Route
            }
            className={cn(
              "rounded-xl px-4 py-3 transition-opacity hover:opacity-80",
              tone,
            )}
          >
            <p className="text-2xl font-semibold tabular-nums">
              {statusCount(status)}
            </p>
            <p className="text-xs opacity-80">{taskStatusLabels[status]}</p>
          </Link>
        ))}
      </div>

      <LinkTabs
        tabs={(Object.keys(VIEWS) as View[]).map((value) => ({
          label: VIEWS[value],
          href: keepParams(value),
          active: view === value,
          count: counts[value],
        }))}
      />

      <StudioFilters
        placeholder="Search tasks…"
        selects={[
          {
            param: "projectId",
            allLabel: "All projects",
            options: projectOptions.map((p) => ({
              value: p.id,
              label: p.name,
            })),
          },
          {
            param: "assignedTo",
            allLabel: "Anyone",
            options: [
              { value: "unassigned", label: "Unassigned" },
              ...memberOptions.map((m) => ({ value: m.id, label: m.name })),
            ],
          },
          {
            param: "type",
            allLabel: "All deliverables",
            options: toOptions(taskTypeLabels),
          },
        ]}
      />

      {tasks.length === 0 ? (
        <EmptyState
          className="rounded-xl border border-dashed border-slate-300 bg-white"
          icon={Film}
          title={everything.length ? "Nothing here" : "No tasks yet"}
          description={
            everything.length
              ? "No tasks match this view."
              : "Track culling, edits, films and albums so nothing slips past its delivery date."
          }
          action={everything.length ? undefined : addButton}
        />
      ) : (
        <TableShell>
          <thead>
            <tr>
              <Th>Task</Th>
              <Th>Deliverable</Th>
              <Th>Assigned</Th>
              <Th>Due</Th>
              <Th>Priority</Th>
              <Th>Status</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {tasks.map((task) => (
              <tr key={task.id} className="hover:bg-slate-50/60">
                <Td>
                  <div className="font-medium text-slate-950">{task.title}</div>
                  {task.projectId && !canOpenProjects ? (
                    <span className="text-xs text-muted-foreground">
                      {projectName.get(task.projectId) ?? "—"}
                    </span>
                  ) : task.projectId ? (
                    <Link
                      href={`/studio/projects/${task.projectId}` as Route}
                      className="text-xs text-muted-foreground hover:text-primary"
                    >
                      {projectName.get(task.projectId) ?? "—"}
                    </Link>
                  ) : (
                    <span className="text-xs text-muted-foreground">
                      General
                    </span>
                  )}
                </Td>
                <Td>{taskTypeLabels[task.type]}</Td>
                <Td className="text-muted-foreground">
                  {task.assignedTo
                    ? (memberName.get(task.assignedTo) ?? "—")
                    : "—"}
                </Td>
                <Td
                  className={cn(
                    "whitespace-nowrap",
                    isOverdue(task)
                      ? "font-medium text-red-600"
                      : "text-muted-foreground",
                  )}
                >
                  {task.dueDate ? formatDay(task.dueDate) : "—"}
                  {isOverdue(task) && (
                    <div className="text-xs font-normal">Overdue</div>
                  )}
                </Td>
                <Td
                  className={cn("text-sm", taskPriorityStyles[task.priority])}
                >
                  {task.priority === "none"
                    ? "—"
                    : taskPriorityLabels[task.priority]}
                </Td>
                <Td>
                  <TaskStatusSelect task={task} />
                </Td>
                <Td>
                  <TaskRowActions
                    task={task}
                    projects={projectOptions}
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
