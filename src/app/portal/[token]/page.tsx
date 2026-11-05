import {
  ArrowUpRight,
  CalendarDays,
  CheckCircle2,
  Circle,
  Gift,
  MapPin,
  Phone,
} from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PortalRequestForm } from "@/components/studio/portal-request-form";
import { deliveryPath } from "@/lib/delivery";
import {
  formatDay,
  requestCategoryLabels,
  STUDIO_NAME,
  shootTypeLabels,
  taskStatusLabels,
  taskStatusStyles,
  taskTypeLabels,
  todayKey,
} from "@/lib/studio";
import { cn } from "@/lib/utils";
import { getPortal } from "@/server/services/studio-ops";

export const metadata: Metadata = {
  title: "Your project",
  robots: { index: false, follow: false },
};

export default async function ClientPortalPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const portal = /^[a-z0-9]{24}$/.test(token) ? await getPortal(token) : null;

  if (!portal) notFound();

  const { studio, project, deliverables, requests, deliveryPage } = portal;
  const today = todayKey();
  const delivered = deliverables.filter((d) => d.status === "done").length;

  return (
    <main data-studio className="min-h-svh bg-white px-4 py-10 sm:py-14">
      <div className="mx-auto max-w-2xl space-y-10">
        <header>
          <p className="text-xs font-medium uppercase tracking-wider text-primary">
            {studio.name}
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
            {project.name}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Hi {project.clientName.split(" ")[0]}! Everything about your{" "}
            {shootTypeLabels[project.type].toLowerCase()} in one place.
          </p>
        </header>

        {deliveryPage && (
          <a
            href={deliveryPath(deliveryPage.slug)}
            className="flex items-center gap-4 rounded-2xl bg-slate-950 p-5 text-white transition hover:bg-slate-900"
          >
            <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-white/10">
              <Gift className="size-5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">
                Your deliverables are ready
              </span>
              <span className="block text-sm text-white/70">
                Films, photos and files from every event, in one place.
              </span>
            </span>
            <ArrowUpRight className="size-5 shrink-0" />
          </a>
        )}

        {project.events.length > 0 && (
          <section>
            <h2 className="text-sm font-semibold">Schedule</h2>
            <ul className="mt-3 space-y-2">
              {project.events.map((event) => (
                <li
                  key={event.id}
                  className={cn(
                    "flex items-center gap-4 rounded-xl border border-slate-200 p-3",
                    event.dateKey < today && "opacity-60",
                  )}
                >
                  <span className="flex w-12 shrink-0 flex-col items-center rounded-lg bg-primary/5 py-1.5 text-primary">
                    <span className="text-[10px] font-semibold uppercase">
                      {formatDay(event.dateKey, "short").split(" ")[1]}
                    </span>
                    <span className="text-lg font-semibold leading-none">
                      {Number(event.dateKey.slice(8, 10))}
                    </span>
                  </span>
                  <div className="min-w-0">
                    <p className="font-medium">{event.name}</p>
                    <p className="flex flex-wrap gap-x-3 text-xs text-muted-foreground">
                      <span className="flex items-center gap-1">
                        <CalendarDays className="size-3" />
                        {formatDay(event.dateKey, "long")}
                        {event.startTime && ` · ${event.startTime}`}
                      </span>
                      {event.venue && (
                        <span className="flex items-center gap-1">
                          <MapPin className="size-3" />
                          {event.venue}
                        </span>
                      )}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}

        {deliverables.length > 0 && (
          <section>
            <div className="flex items-baseline justify-between">
              <h2 className="text-sm font-semibold">Deliverables</h2>
              <span className="text-xs text-muted-foreground">
                {delivered} of {deliverables.length} ready
              </span>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full bg-emerald-500"
                style={{
                  width: `${(delivered / deliverables.length) * 100}%`,
                }}
              />
            </div>
            <ul className="mt-3 divide-y divide-slate-100 rounded-xl border border-slate-200">
              {deliverables.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-3 px-4 py-3"
                >
                  <span className="flex items-center gap-3 text-sm">
                    {item.status === "done" ? (
                      <CheckCircle2 className="size-4 text-emerald-500" />
                    ) : (
                      <Circle className="size-4 text-slate-300" />
                    )}
                    <span>
                      {item.title}
                      <span className="text-muted-foreground">
                        {" "}
                        · {taskTypeLabels[item.type]}
                      </span>
                    </span>
                  </span>
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset",
                      taskStatusStyles[item.status].pill,
                    )}
                  >
                    {taskStatusLabels[item.status]}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="rounded-xl border border-slate-200 p-5">
          <h2 className="font-semibold">Send a request</h2>
          <p className="mt-0.5 mb-4 text-sm text-muted-foreground">
            Want a change to your photos, film or album? Tell {studio.name} here
            and it goes straight to their team.
          </p>
          <PortalRequestForm token={token} />
        </section>

        {requests.length > 0 && (
          <section>
            <h2 className="text-sm font-semibold">Your requests</h2>
            <ul className="mt-3 space-y-2">
              {requests.map((request) => (
                <li
                  key={request.id}
                  className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 px-4 py-3 text-sm"
                >
                  <div>
                    <p>{request.message}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {requestCategoryLabels[request.category]}
                    </p>
                  </div>
                  <span
                    className={cn(
                      "shrink-0 rounded-full px-2 py-0.5 text-xs font-medium",
                      request.status === "done"
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-amber-50 text-amber-700",
                    )}
                  >
                    {request.status === "done" ? "Done" : "With the team"}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <footer className="space-y-3 text-center">
          {studio.phone && (
            <a
              href={`tel:${studio.phone}`}
              className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
            >
              <Phone className="size-4" />
              {studio.phone}
            </a>
          )}
          <p className="text-xs text-muted-foreground">
            Powered by {STUDIO_NAME} · Photographers4U
          </p>
        </footer>
      </div>
    </main>
  );
}
