"use client";

import {
  Archive,
  ArchiveRestore,
  Check,
  Copy,
  ExternalLink,
  Gift,
  Loader2,
  Pencil,
  Plus,
} from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useStudioAction } from "@/components/studio/studio-form";
import { Pill, StudioCard } from "@/components/studio/studio-ui";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { apiClient } from "@/lib/api-client";
import {
  deliveryPath,
  deliveryStatusLabels,
  deliveryStatusStyles,
} from "@/lib/delivery";
import { cn } from "@/lib/utils";
import type { DeliveryStatus } from "@/zod/schema/studio-delivery";

function useCreateDelivery() {
  const router = useRouter();
  const { run, isPending } = useStudioAction();

  function create(projectId: string) {
    return run<{ id: string }>(
      () => apiClient.studio.deliveries.$post({ json: { projectId } }),
      {
        onSuccess: ({ id }) =>
          router.push(`/studio/deliverables/${id}` as Route),
      },
    );
  }

  return { create, isPending };
}

/** "New page" on the list: pick a project that doesn't have one yet. */
export function NewDeliveryButton({
  projects,
}: {
  projects: { id: string; name: string; clientName: string }[];
}) {
  const [open, setOpen] = useState(false);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const { create, isPending } = useCreateDelivery();

  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Plus />
        New page
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md sm:max-w-md">
          <div>
            <DialogTitle>New deliverables page</DialogTitle>
            <DialogDescription className="mt-1.5">
              Each project gets one page. Pick the project to start from: its
              events become sections you can fill with links.
            </DialogDescription>
          </div>
          {projects.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-300 px-4 py-6 text-center text-sm text-muted-foreground">
              Every project already has a page.{" "}
              <Link href="/studio/projects" className="text-primary underline">
                Create a project
              </Link>{" "}
              first.
            </div>
          ) : (
            <ul className="max-h-80 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
              {projects.map((project) => (
                <li key={project.id}>
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => {
                      setPendingId(project.id);
                      void create(project.id);
                    }}
                    className="flex w-full items-center gap-3 px-3 py-2.5 text-left text-sm hover:bg-slate-50 disabled:opacity-60"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">
                        {project.name}
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {project.clientName}
                      </span>
                    </span>
                    {isPending && pendingId === project.id && (
                      <Loader2 className="size-4 animate-spin" />
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

export function CopyDeliveryLinkButton({
  slug,
  className,
}: {
  slug: string;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      className={className}
      aria-label="Copy link"
      title="Copy link"
      onClick={async () => {
        await navigator.clipboard.writeText(
          `${window.location.origin}${deliveryPath(slug)}`,
        );
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
    >
      {copied ? <Check /> : <Copy />}
    </Button>
  );
}

export function ArchiveDeliveryButton({
  id,
  status,
  className,
}: {
  id: string;
  status: DeliveryStatus;
  className?: string;
}) {
  const { run, isPending } = useStudioAction();
  const archived = status === "archived";

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      className={className}
      disabled={isPending}
      aria-label={archived ? "Restore" : "Archive"}
      title={archived ? "Restore as draft" : "Archive"}
      onClick={() =>
        run(
          () =>
            apiClient.studio.deliveries[":id"].status.$patch({
              param: { id },
              json: { status: archived ? "draft" : "archived" },
            }),
          { success: archived ? "Page restored as a draft" : "Page archived" },
        )
      }
    >
      {archived ? <ArchiveRestore /> : <Archive />}
    </Button>
  );
}

/** Project page sidebar card: create or open the project's page. */
export function DeliveryProjectCard({
  projectId,
  delivery,
}: {
  projectId: string;
  delivery: { id: string; slug: string; status: DeliveryStatus } | null;
}) {
  const { create, isPending } = useCreateDelivery();

  return (
    <StudioCard className="space-y-3 p-5">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="font-semibold">Deliverables page</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            A themed page with every film, gallery and file, event by event.
          </p>
        </div>
        {delivery && (
          <Pill className={deliveryStatusStyles[delivery.status]}>
            {deliveryStatusLabels[delivery.status]}
          </Pill>
        )}
      </div>
      {delivery ? (
        <div className="flex gap-2">
          <Button asChild className="flex-1">
            <Link href={`/studio/deliverables/${delivery.id}` as Route}>
              <Pencil />
              Edit page
            </Link>
          </Button>
          <CopyDeliveryLinkButton
            slug={delivery.slug}
            className={cn("size-8 border border-slate-200")}
          />
          <Button
            asChild
            variant="outline"
            size="icon"
            aria-label="Open page"
            title="Open page"
          >
            <a
              href={deliveryPath(delivery.slug)}
              target="_blank"
              rel="noreferrer"
            >
              <ExternalLink />
            </a>
          </Button>
        </div>
      ) : (
        <Button
          variant="outline"
          className="w-full"
          disabled={isPending}
          onClick={() => create(projectId)}
        >
          {isPending ? <Loader2 className="animate-spin" /> : <Gift />}
          Create deliverables page
        </Button>
      )}
    </StudioCard>
  );
}
