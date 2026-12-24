import { ChevronDown, HardDrive, ShieldCheck } from "lucide-react";
import type { Metadata, Route } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { DataRecordSheet } from "@/components/studio/data-record-sheet";
import {
  EmptyState,
  Pill,
  StatCard,
  StudioPageHeader,
} from "@/components/studio/studio-ui";
import {
  dataStatusLabels,
  dataStatusStyles,
  formatDay,
  memberRoleLabels,
  shootTypeLabels,
} from "@/lib/studio";
import { studioCan } from "@/lib/studio-permissions";
import { cn } from "@/lib/utils";
import { getStudioPageContext } from "@/server/services/studio";
import { getDataOverview } from "@/server/services/studio-ops";

export const metadata: Metadata = { title: "Data backup" };

function Progress({ value, total }: { value: number; total: number }) {
  const percent = total ? (value / total) * 100 : 0;
  return (
    <div className="h-1.5 w-24 overflow-hidden rounded-full bg-slate-100">
      <div
        className={cn(
          "h-full",
          percent === 100 ? "bg-emerald-500" : "bg-amber-400",
        )}
        style={{ width: `${percent}%` }}
      />
    </div>
  );
}

export default async function StudioDataPage() {
  const { studio, access } = await getStudioPageContext(
    await headers(),
    "data.manage",
  );
  const canOpenProjects = studioCan(access.role, "studio.manage");
  const overview = await getDataOverview(
    studio,
    access.role === "editor" || access.role === "crew"
      ? (access.member?.id ?? null)
      : undefined,
  );

  return (
    <>
      <StudioPageHeader
        title="Data backup"
        subtitle="Where every crew member's footage lives after each shoot, so no card gets formatted too early."
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          icon={HardDrive}
          label="Card slots to track"
          value={overview.total}
          hint="Crew × events that have happened"
        />
        <StatCard
          icon={HardDrive}
          label="Copied"
          value={`${overview.recorded}/${overview.total}`}
          tone="warning"
        />
        <StatCard
          icon={ShieldCheck}
          label="Backed up twice"
          value={`${overview.backedUp}/${overview.total}`}
          tone="success"
        />
      </div>

      {overview.projects.length === 0 ? (
        <EmptyState
          className="rounded-xl border border-dashed border-slate-300 bg-white"
          icon={HardDrive}
          title="Nothing to track yet"
          description="After an event with assigned crew has happened, each person's cards show up here to log."
        />
      ) : (
        <div className="space-y-3">
          {overview.projects.map((project) => {
            const complete = project.backedUp === project.total;
            return (
              <details
                key={project.id}
                open={!complete}
                className="group rounded-xl border border-slate-200 bg-white shadow-xs"
              >
                <summary className="flex cursor-pointer list-none items-center gap-4 px-5 py-4 [&::-webkit-details-marker]:hidden">
                  <HardDrive className="size-4 text-primary" />
                  <span className="min-w-0 flex-1 font-medium">
                    {project.name}
                  </span>
                  <Pill className="hidden bg-slate-100 text-slate-600 ring-slate-500/10 sm:inline-flex">
                    {shootTypeLabels[project.type]}
                  </Pill>
                  <Progress value={project.backedUp} total={project.total} />
                  <span
                    className={cn(
                      "w-24 text-right text-xs font-medium tabular-nums",
                      complete ? "text-emerald-600" : "text-amber-600",
                    )}
                  >
                    {project.backedUp}/{project.total} safe
                  </span>
                  <ChevronDown className="size-4 text-muted-foreground transition-transform group-open:rotate-180" />
                </summary>
                <div className="space-y-4 border-t border-slate-100 px-5 py-4">
                  {project.events.map((event) => (
                    <div key={event.id}>
                      <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                        {event.name} · {formatDay(event.dateKey)}
                      </p>
                      <ul className="divide-y divide-slate-100 rounded-lg border border-slate-100">
                        {event.crew.map((slot) => (
                          <li
                            key={slot.memberId}
                            className="flex flex-wrap items-center gap-3 px-3 py-2.5"
                          >
                            <div className="min-w-40 flex-1">
                              <p className="text-sm font-medium">
                                {slot.memberName}
                              </p>
                              <p className="text-xs text-muted-foreground">
                                {memberRoleLabels[slot.role]}
                              </p>
                            </div>
                            <div className="min-w-48 flex-1 text-xs text-muted-foreground">
                              {slot.primaryLocation || slot.backupLocation ? (
                                <>
                                  <div>
                                    Primary: {slot.primaryLocation ?? "—"}
                                  </div>
                                  <div>
                                    Backup: {slot.backupLocation ?? "—"}
                                  </div>
                                </>
                              ) : (
                                "No location logged"
                              )}
                            </div>
                            <Pill className={dataStatusStyles[slot.status]}>
                              {dataStatusLabels[slot.status]}
                            </Pill>
                            <DataRecordSheet
                              projectId={project.id}
                              eventId={event.id}
                              eventName={event.name}
                              memberId={slot.memberId}
                              memberName={slot.memberName}
                              record={slot}
                            />
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                  {canOpenProjects ? (
                    <Link
                      href={`/studio/projects/${project.id}` as Route}
                      className="inline-block text-xs text-primary hover:underline"
                    >
                      Open project
                    </Link>
                  ) : null}
                </div>
              </details>
            );
          })}
        </div>
      )}
    </>
  );
}
