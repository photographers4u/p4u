import { CalendarDays, FolderClosed, Table2 } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import {
  dateToKey,
  formatDay,
  projectStatusLabels,
  shootTypeLabels,
} from "@/lib/studio";
import { cn } from "@/lib/utils";
import type { StudioProjectRecord } from "@/server/db/dal/studio";
import type { ShootType } from "@/zod/schema/studio";

export type ProjectsView = "table" | "folders";

/** Table / Folders switch. Links keep the current search and status. */
export function ProjectViewToggle({
  view,
  hrefFor,
}: {
  view: ProjectsView;
  hrefFor: Record<ProjectsView, string>;
}) {
  const options = [
    { value: "table", label: "Table", icon: Table2 },
    { value: "folders", label: "Folders", icon: FolderClosed },
  ] as const;

  return (
    <nav
      aria-label="Project view"
      className="inline-flex shrink-0 rounded-lg border border-slate-200 bg-white p-0.5"
    >
      {options.map(({ value, label, icon: Icon }) => {
        const active = view === value;
        return (
          <Link
            key={value}
            href={hrefFor[value] as Route}
            scroll={false}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm transition-colors",
              active
                ? "bg-slate-900 font-medium text-white"
                : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
            )}
          >
            <Icon className="size-4" />
            <span className="max-sm:sr-only">{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

/** Folder colour per shoot type, so a glance tells weddings from products. */
const FOLDER_COLORS: Record<ShootType, { back: string; front: string }> = {
  wedding: {
    back: "bg-rose-700",
    front: "from-rose-500 to-rose-600",
  },
  pre_wedding: {
    back: "bg-pink-700",
    front: "from-pink-500 to-pink-600",
  },
  engagement: {
    back: "bg-fuchsia-700",
    front: "from-fuchsia-500 to-fuchsia-600",
  },
  birthday: {
    back: "bg-amber-700",
    front: "from-amber-500 to-amber-600",
  },
  maternity: {
    back: "bg-violet-700",
    front: "from-violet-500 to-violet-600",
  },
  baby: {
    back: "bg-sky-700",
    front: "from-sky-500 to-sky-600",
  },
  corporate: {
    back: "bg-slate-700",
    front: "from-slate-500 to-slate-600",
  },
  portrait: {
    back: "bg-indigo-700",
    front: "from-indigo-500 to-indigo-600",
  },
  product: {
    back: "bg-purple-700",
    front: "from-purple-500 to-purple-600",
  },
  fashion: {
    back: "bg-emerald-700",
    front: "from-emerald-500 to-emerald-600",
  },
  other: {
    back: "bg-blue-700",
    front: "from-blue-500 to-blue-600",
  },
};

export function ProjectFolderGrid({
  projects,
  today,
}: {
  projects: StudioProjectRecord[];
  today: string;
}) {
  return (
    <ul className="grid grid-cols-2 gap-x-5 gap-y-8 pt-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
      {projects.map((project) => (
        <li key={project.id}>
          <ProjectFolder project={project} today={today} />
        </li>
      ))}
    </ul>
  );
}

function ProjectFolder({
  project,
  today,
}: {
  project: StudioProjectRecord;
  today: string;
}) {
  const color = FOLDER_COLORS[project.type] ?? FOLDER_COLORS.other;
  const next = project.events.find((e) => dateToKey(e.date) >= today);
  const muted = project.status !== "active";

  return (
    <Link
      href={`/studio/projects/${project.id}` as Route}
      aria-label={`${project.name}, ${project.clientName}`}
      className={cn(
        "group relative block aspect-[6/5] rounded-2xl outline-none [perspective:800px] focus-visible:ring-4 focus-visible:ring-primary/30",
        muted && "opacity-75 hover:opacity-100",
      )}
    >
      {/* Back of the folder with its tab. */}
      <span
        aria-hidden
        className={cn(
          "absolute top-0 left-[4%] h-[18%] w-[42%] rounded-t-xl [clip-path:polygon(0_0,72%_0,100%_100%,0_100%)]",
          color.back,
        )}
      />
      <span
        aria-hidden
        className={cn(
          "absolute inset-x-[4%] top-[8%] bottom-[6%] rounded-2xl",
          color.back,
        )}
      />

      {/* Paper peeking out; lifts on hover. */}
      <span
        aria-hidden
        className="absolute inset-x-[9%] top-[14%] h-[30%] rounded-lg bg-white shadow-sm transition-transform duration-300 group-hover:-translate-y-[10%]"
      />

      {/* Front panel. */}
      <span
        className={cn(
          "absolute inset-x-0 top-[20%] bottom-0 flex origin-bottom flex-col justify-between overflow-hidden rounded-2xl bg-linear-to-b p-[7%] text-white shadow-[0_18px_30px_-14px_rgba(15,23,42,0.45)] ring-1 ring-white/25 ring-inset transition-transform duration-300 group-hover:[transform:rotateX(-12deg)]",
          color.front,
        )}
      >
        <span className="min-w-0">
          <span className="line-clamp-2 text-base font-semibold leading-tight drop-shadow-sm sm:text-lg">
            {project.name}
          </span>
          <span className="mt-0.5 block truncate text-xs text-white/85">
            {project.clientName}
          </span>
        </span>

        <span className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium">
          <span className="rounded-full bg-white/20 px-2 py-0.5 backdrop-blur-sm">
            {shootTypeLabels[project.type]}
          </span>
          {next ? (
            <span className="flex items-center gap-1 rounded-full bg-white/20 px-2 py-0.5 backdrop-blur-sm">
              <CalendarDays className="size-3" />
              {formatDay(next.date, "short")}
            </span>
          ) : null}
          {muted && (
            <span className="rounded-full bg-black/20 px-2 py-0.5">
              {projectStatusLabels[project.status]}
            </span>
          )}
        </span>
      </span>
    </Link>
  );
}
