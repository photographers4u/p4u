import { FolderOpen, Pencil, Plus } from "lucide-react";
import type { Metadata, Route } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { DeleteProjectButton } from "@/components/studio/project-actions";
import {
  ProjectFolderGrid,
  type ProjectsView,
  ProjectViewToggle,
} from "@/components/studio/project-folders";
import { ProjectSheet } from "@/components/studio/project-sheet";
import { listLimit, ShowMoreLink } from "@/components/studio/show-more-link";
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
  contractStatusLabels,
  contractStatusStyles,
  dateToKey,
  formatDay,
  formatInr,
  projectStatusLabels,
  projectStatusStyles,
  shootTypeLabels,
  todayKey,
} from "@/lib/studio";
import { cn } from "@/lib/utils";
import { getStudioPageContext, listProjects } from "@/server/services/studio";
import { projectStatusValues } from "@/zod/schema/studio";

export const metadata: Metadata = { title: "Projects" };

export default async function StudioProjectsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParamsRecord>;
}) {
  const { user } = await getStudioPageContext(await headers());
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q : undefined;
  const status = projectStatusValues.find((value) => value === params.status);
  const limit = listLimit(params);
  const { projects, counts } = await listProjects(user.id, {
    q,
    status,
    limit,
  });
  const total = Object.values(counts).reduce((sum, n) => sum + (n ?? 0), 0);
  const today = todayKey();
  const view: ProjectsView = params.view === "folders" ? "folders" : "table";

  /** Builds a projects URL, keeping search, status and view unless overridden. */
  function projectsHref(changes: Record<string, string | undefined>) {
    const next = new URLSearchParams();
    const merged = {
      q,
      status,
      view: view === "folders" ? "folders" : undefined,
      ...changes,
    };
    for (const [key, value] of Object.entries(merged)) {
      if (value) next.set(key, value);
    }
    const query = next.toString();
    return query ? `/studio/projects?${query}` : "/studio/projects";
  }

  const newButton = (
    <ProjectSheet
      trigger={
        <Button>
          <Plus />
          New project
        </Button>
      }
    />
  );

  return (
    <>
      <StudioPageHeader
        title="Projects"
        subtitle="Booked shoots, their events, crew and contract status."
        actions={newButton}
      />

      <LinkTabs
        tabs={[
          {
            label: "All",
            href: projectsHref({ status: undefined, q: undefined }),
            active: !status,
            count: total,
          },
          ...projectStatusValues.map((value) => ({
            label: projectStatusLabels[value],
            href: projectsHref({ status: value, q: undefined }),
            active: status === value,
            count: counts[value] ?? 0,
          })),
        ]}
      />

      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <StudioFilters placeholder="Search project or client…" />
        </div>
        <ProjectViewToggle
          view={view}
          hrefFor={{
            table: projectsHref({ view: undefined }),
            folders: projectsHref({ view: "folders" }),
          }}
        />
      </div>

      {projects.length === 0 ? (
        <EmptyState
          className="rounded-xl border border-dashed border-slate-300 bg-white"
          icon={FolderOpen}
          title={total ? "Nothing here" : "No projects yet"}
          description={
            total
              ? "No projects match this view."
              : "Create a project when a client books, or hit “Book” on an enquiry to convert it."
          }
          action={total ? undefined : newButton}
        />
      ) : view === "folders" ? (
        <ProjectFolderGrid projects={projects} today={today} />
      ) : (
        <TableShell>
          <thead>
            <tr>
              <Th>Project</Th>
              <Th>Type</Th>
              <Th>Next event</Th>
              <Th>Crew</Th>
              <Th className="text-right">Value</Th>
              <Th>Status</Th>
              <Th>Contract</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {projects.map((project) => {
              const next =
                project.events.find((e) => dateToKey(e.date) >= today) ??
                project.events.at(-1);
              const needed = project.events.reduce(
                (sum, e) => sum + e.crewNeeded,
                0,
              );
              const filled = project.events.reduce(
                (sum, e) => sum + Math.min(e.crew.length, e.crewNeeded),
                0,
              );

              return (
                <tr key={project.id} className="hover:bg-slate-50/60">
                  <Td>
                    <Link
                      href={`/studio/projects/${project.id}` as Route}
                      className="font-medium text-slate-950 hover:text-primary"
                    >
                      {project.name}
                    </Link>
                    <div className="text-xs text-muted-foreground">
                      {project.clientName}
                    </div>
                  </Td>
                  <Td>
                    <Pill className="bg-slate-100 text-slate-600 ring-slate-500/10">
                      {shootTypeLabels[project.type]}
                    </Pill>
                  </Td>
                  <Td className="whitespace-nowrap">
                    {next ? (
                      <>
                        <div>{formatDay(next.date)}</div>
                        <div className="text-xs text-muted-foreground">
                          {next.name}
                          {project.events.length > 1 &&
                            ` · ${project.events.length} events`}
                        </div>
                      </>
                    ) : (
                      <span className="text-muted-foreground">No events</span>
                    )}
                  </Td>
                  <Td className="tabular-nums">
                    {needed ? (
                      <span
                        className={cn(
                          filled < needed
                            ? "text-amber-600"
                            : "text-emerald-600",
                        )}
                      >
                        {filled}/{needed}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </Td>
                  <Td className="text-right tabular-nums">
                    {formatInr(project.totalValue)}
                  </Td>
                  <Td>
                    <Pill className={projectStatusStyles[project.status]}>
                      {projectStatusLabels[project.status]}
                    </Pill>
                  </Td>
                  <Td
                    className={cn(
                      "text-sm font-medium",
                      contractStatusStyles[project.contractStatus],
                    )}
                  >
                    {contractStatusLabels[project.contractStatus]}
                  </Td>
                  <Td>
                    <div className="flex justify-end gap-1">
                      <ProjectSheet
                        project={project}
                        trigger={
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label="Edit project"
                          >
                            <Pencil />
                          </Button>
                        }
                      />
                      <DeleteProjectButton
                        id={project.id}
                        name={project.name}
                      />
                    </div>
                  </Td>
                </tr>
              );
            })}
          </tbody>
        </TableShell>
      )}
      <ShowMoreLink
        pathname="/studio/projects"
        params={params}
        limit={limit}
        shown={projects.length}
      />
    </>
  );
}
