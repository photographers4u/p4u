import { MessagesSquare, Plus } from "lucide-react";
import type { Metadata, Route } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { LogRequestSheet, RequestCard } from "@/components/studio/request-card";
import { EmptyState, StudioPageHeader } from "@/components/studio/studio-ui";
import { Button } from "@/components/ui/button";
import type { SearchParamsRecord } from "@/lib/search-params";
import { daysSince, requestCategoryLabels } from "@/lib/studio";
import { cn } from "@/lib/utils";
import {
  getStudioPageContext,
  listMembers,
  listProjects,
} from "@/server/services/studio";
import { listClientRequests } from "@/server/services/studio-ops";
import { requestCategoryValues } from "@/zod/schema/studio";

export const metadata: Metadata = { title: "Client requests" };

export default async function StudioRequestsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParamsRecord>;
}) {
  const { user, studio } = await getStudioPageContext(await headers());
  const params = await searchParams;
  const status = params.status === "done" ? "done" : "open";
  const category = requestCategoryValues.find((v) => v === params.category);

  const [members, { projects }, all] = await Promise.all([
    listMembers(user.id),
    listProjects(user.id, {}),
    listClientRequests(studio.id, { status }),
  ]);
  const openCount =
    status === "open"
      ? all.length
      : (await listClientRequests(studio.id, { status: "open" })).length;
  const requests = category ? all.filter((r) => r.category === category) : all;
  const waiting = all.filter(
    (r) => r.status === "open" && daysSince(r.createdAt) >= 3,
  ).length;

  const projectById = new Map(projects.map((p) => [p.id, p]));
  const memberOptions = members.map(({ id, name }) => ({ id, name }));
  const projectOptions = projects
    .filter((p) => p.status !== "archived")
    .map(({ id, name }) => ({ id, name }));

  const href = (next: { status?: string; category?: string | null }) => {
    const query = new URLSearchParams();
    const nextStatus = next.status ?? status;
    if (nextStatus === "done") query.set("status", "done");
    const nextCategory = next.category === undefined ? category : next.category;
    if (nextCategory) query.set("category", nextCategory);
    const qs = query.toString();
    return `/studio/requests${qs ? `?${qs}` : ""}` as Route;
  };

  return (
    <>
      <StudioPageHeader
        title="Client requests"
        subtitle={`${openCount} open · ${waiting} waiting 3+ days · from client portals, WhatsApp and calls`}
        actions={
          <>
            <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
              {(["open", "done"] as const).map((value) => (
                <Link
                  key={value}
                  href={href({ status: value })}
                  className={cn(
                    "rounded-md px-3 py-1.5 text-sm transition-colors",
                    status === value
                      ? "bg-slate-950 text-white"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {value === "open" ? `Open · ${openCount}` : "Done"}
                </Link>
              ))}
            </div>
            <LogRequestSheet
              projects={projectOptions}
              trigger={
                <Button disabled={projectOptions.length === 0}>
                  <Plus />
                  Log request
                </Button>
              }
            />
          </>
        }
      />

      <div className="flex flex-wrap gap-2">
        {[null, ...requestCategoryValues].map((value) => {
          const count = value
            ? all.filter((r) => r.category === value).length
            : all.length;
          const active = (category ?? null) === value;
          return (
            <Link
              key={value ?? "all"}
              href={href({ category: value })}
              className={cn(
                "rounded-full border px-3 py-1 text-sm transition-colors",
                active
                  ? "border-slate-950 bg-slate-950 text-white"
                  : "border-slate-200 bg-white text-slate-700 hover:border-slate-300",
              )}
            >
              {value ? requestCategoryLabels[value] : "All"}{" "}
              <span className={active ? "text-white/70" : "text-slate-400"}>
                {count}
              </span>
            </Link>
          );
        })}
      </div>

      {requests.length === 0 ? (
        <EmptyState
          className="rounded-xl border border-dashed border-slate-300 bg-white"
          icon={MessagesSquare}
          title={status === "open" ? "Inbox zero" : "Nothing resolved yet"}
          description="Share a project's client portal link and your clients can send requests straight here. No more digging through WhatsApp."
        />
      ) : (
        <div className="space-y-3">
          {requests.map((request) => {
            const project = projectById.get(request.projectId);
            return (
              <RequestCard
                key={request.id}
                request={request}
                project={
                  project
                    ? {
                        id: project.id,
                        name: project.name,
                        clientPhone: project.clientPhone,
                      }
                    : null
                }
                members={memberOptions}
              />
            );
          })}
        </div>
      )}
    </>
  );
}
