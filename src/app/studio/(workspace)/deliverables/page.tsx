import { ExternalLink, Gift, LayoutGrid, List, Lock } from "lucide-react";
import type { Metadata, Route } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import {
  ArchiveDeliveryButton,
  CopyDeliveryLinkButton,
  NewDeliveryButton,
} from "@/components/deliveries/delivery-actions";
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
import {
  DELIVERY_THEMES,
  deliveryMonogram,
  deliveryPath,
  deliveryStatusLabels,
  deliveryStatusStyles,
} from "@/lib/delivery";
import type { SearchParamsRecord } from "@/lib/search-params";
import { dateToKey, formatDay } from "@/lib/studio";
import { cn } from "@/lib/utils";
import { getStudioPageContext } from "@/server/services/studio";
import {
  type DeliverySort,
  listDeliveries,
  listProjectsWithoutDelivery,
} from "@/server/services/studio-delivery";
import { deliveryStatusValues } from "@/zod/schema/studio-delivery";

export const metadata: Metadata = { title: "Deliverables" };

const sortValues: DeliverySort[] = ["updated", "name", "created"];

export default async function StudioDeliverablesPage({
  searchParams,
}: {
  searchParams: Promise<SearchParamsRecord>;
}) {
  const { user } = await getStudioPageContext(
    await headers(),
    "production.manage",
  );
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q : undefined;
  const status = deliveryStatusValues.find((value) => value === params.status);
  const sort = sortValues.find((value) => value === params.sort) ?? "updated";
  const view = params.view === "list" ? "list" : "grid";

  const [{ deliveries, counts }, freeProjects] = await Promise.all([
    listDeliveries(user.id, { q, status, sort }),
    listProjectsWithoutDelivery(user.id),
  ]);
  const total = Object.values(counts).reduce((sum, n) => sum + (n ?? 0), 0);

  /** Same page, one query param changed (keeps search, sort and view). */
  function hrefWith(changes: Record<string, string | null>) {
    const query = new URLSearchParams();
    const current = {
      q,
      status,
      sort: sort === "updated" ? undefined : sort,
      view: view === "grid" ? undefined : view,
    };
    for (const [key, value] of Object.entries({ ...current, ...changes })) {
      if (value) query.set(key, value);
    }
    const search = query.toString();
    return search ? `/studio/deliverables?${search}` : "/studio/deliverables";
  }

  const newButton = <NewDeliveryButton projects={freeProjects} />;

  return (
    <>
      <StudioPageHeader
        title="Deliverables"
        subtitle="A themed page per project where clients find every film, gallery and file, event by event."
        actions={newButton}
      />

      <LinkTabs
        tabs={[
          {
            label: "All",
            href: hrefWith({ status: null }),
            active: !status,
            count: total,
          },
          ...deliveryStatusValues.map((value) => ({
            label: deliveryStatusLabels[value],
            href: hrefWith({ status: value }),
            active: status === value,
            count: counts[value] ?? 0,
          })),
        ]}
      />

      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <StudioFilters
            placeholder="Search pages…"
            selects={[
              {
                param: "sort",
                allLabel: "Recently updated",
                options: [
                  { value: "name", label: "Name (A–Z)" },
                  { value: "created", label: "Newest first" },
                ],
              },
            ]}
          />
        </div>
        <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
          {(["grid", "list"] as const).map((value) => {
            const Icon = value === "grid" ? LayoutGrid : List;
            return (
              <Link
                key={value}
                href={
                  hrefWith({ view: value === "grid" ? null : value }) as Route
                }
                scroll={false}
                className={cn(
                  "flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm transition-colors",
                  view === value
                    ? "bg-slate-950 text-white"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Icon className="size-4" />
                {value === "grid" ? "Grid" : "List"}
              </Link>
            );
          })}
        </div>
      </div>

      {deliveries.length === 0 ? (
        <EmptyState
          className="rounded-xl border border-dashed border-slate-300 bg-white"
          icon={Gift}
          title={total ? "Nothing here" : "No deliverables pages yet"}
          description={
            total
              ? "No pages match this view."
              : "Create a page from a project, then add links to films, galleries and raw files for each event."
          }
          action={total ? undefined : newButton}
        />
      ) : view === "grid" ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {deliveries.map((delivery) => (
            <div
              key={delivery.id}
              className="group overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs transition hover:shadow-md"
            >
              <Link
                href={`/studio/deliverables/${delivery.id}` as Route}
                className="block"
              >
                <div
                  className="relative flex aspect-[16/9] items-center justify-center overflow-hidden"
                  style={{
                    background:
                      delivery.theme === "noir"
                        ? "#171717"
                        : delivery.theme === "heirloom"
                          ? "#f7f1e6"
                          : `linear-gradient(135deg, hsl(${delivery.design.hue} 35% 82%), hsl(${delivery.design.hue} 30% 62%))`,
                  }}
                >
                  {delivery.design.coverUrl ? (
                    // biome-ignore lint/performance/noImgElement: uploaded cover on an external host
                    <img
                      src={delivery.design.coverUrl}
                      alt=""
                      className={cn(
                        "size-full object-cover transition duration-300 group-hover:scale-[1.03]",
                        delivery.theme === "noir" && "opacity-70",
                      )}
                    />
                  ) : (
                    <span
                      className={cn(
                        "text-3xl font-semibold",
                        delivery.theme === "noir"
                          ? "text-white/80"
                          : "text-slate-900/60",
                      )}
                    >
                      {deliveryMonogram(delivery.name)}
                    </span>
                  )}
                  <span className="absolute top-2.5 left-2.5 rounded-full bg-white/90 px-2 py-0.5 text-[11px] font-medium text-slate-700 shadow-xs">
                    {DELIVERY_THEMES[delivery.theme].label}
                  </span>
                </div>
              </Link>
              <div className="flex items-start gap-2 p-4">
                <Link
                  href={`/studio/deliverables/${delivery.id}` as Route}
                  className="min-w-0 flex-1"
                >
                  <p className="flex items-center gap-1.5 truncate font-semibold hover:text-primary">
                    {delivery.name}
                    {delivery.password && (
                      <Lock className="size-3 shrink-0 text-muted-foreground" />
                    )}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {delivery.clientName ?? "Project removed"} · Updated{" "}
                    {formatDay(dateToKey(delivery.updatedAt))}
                  </p>
                </Link>
                <Pill className={deliveryStatusStyles[delivery.status]}>
                  {deliveryStatusLabels[delivery.status]}
                </Pill>
              </div>
              <div className="flex items-center gap-1 border-t border-slate-100 px-3 py-2">
                <CopyDeliveryLinkButton slug={delivery.slug} />
                <a
                  href={deliveryPath(delivery.slug)}
                  target="_blank"
                  rel="noreferrer"
                  className="flex size-7 items-center justify-center rounded-md text-slate-700 hover:bg-slate-100"
                  aria-label="Open page"
                  title="Open page"
                >
                  <ExternalLink className="size-3.5" />
                </a>
                <ArchiveDeliveryButton
                  id={delivery.id}
                  status={delivery.status}
                  className="ml-auto"
                />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <TableShell>
          <thead>
            <tr>
              <Th>Page</Th>
              <Th>Project</Th>
              <Th>Theme</Th>
              <Th>Status</Th>
              <Th>Updated</Th>
              <Th className="text-right">Actions</Th>
            </tr>
          </thead>
          <tbody>
            {deliveries.map((delivery) => (
              <tr key={delivery.id} className="hover:bg-slate-50/60">
                <Td>
                  <Link
                    href={`/studio/deliverables/${delivery.id}` as Route}
                    className="font-medium hover:text-primary"
                  >
                    {delivery.name}
                  </Link>
                  <p className="flex items-center gap-1 text-xs text-muted-foreground">
                    {deliveryPath(delivery.slug)}
                    {delivery.password && <Lock className="size-3" />}
                  </p>
                </Td>
                <Td className="text-muted-foreground">
                  {delivery.projectName ?? "—"}
                </Td>
                <Td>{DELIVERY_THEMES[delivery.theme].label}</Td>
                <Td>
                  <Pill className={deliveryStatusStyles[delivery.status]}>
                    {deliveryStatusLabels[delivery.status]}
                  </Pill>
                </Td>
                <Td className="text-muted-foreground">
                  {formatDay(dateToKey(delivery.updatedAt))}
                </Td>
                <Td>
                  <div className="flex justify-end gap-1">
                    <CopyDeliveryLinkButton slug={delivery.slug} />
                    <ArchiveDeliveryButton
                      id={delivery.id}
                      status={delivery.status}
                    />
                  </div>
                </Td>
              </tr>
            ))}
          </tbody>
        </TableShell>
      )}
    </>
  );
}
