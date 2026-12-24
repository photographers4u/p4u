"use client";

import { FolderPlus, Send, Trash2 } from "lucide-react";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import posthog from "posthog-js";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { apiClient } from "@/lib/api-client";
import { quotationStatusLabels } from "@/lib/studio";
import {
  type QuotationStatus,
  quotationStatusValues,
} from "@/zod/schema/studio";

/** Statuses the studio can pick; "superseded" is set by sending a revision. */
type ManualStatus = Exclude<QuotationStatus, "superseded">;
const manualStatuses = quotationStatusValues.filter(
  (value): value is ManualStatus => value !== "superseded",
);

import { ConfirmAction } from "./confirm-action";
import { useStudioAction } from "./studio-form";

export function QuotationActions({
  id,
  status,
  projectId,
}: {
  id: string;
  status: QuotationStatus;
  projectId: string | null;
}) {
  const router = useRouter();
  const { run, isPending } = useStudioAction();

  const setStatus = (next: ManualStatus, success?: string) =>
    run(
      () =>
        apiClient.studio.quotations[":id"].status.$patch({
          param: { id },
          json: { status: next },
        }),
      {
        success,
        onSuccess: () =>
          posthog.capture("quotation_status_changed", {
            from_status: status,
            to_status: next,
          }),
      },
    );

  return (
    <div className="space-y-3">
      {status === "draft" && (
        <Button
          className="w-full"
          disabled={isPending}
          onClick={() => setStatus("sent", "Marked as sent. Share the link.")}
        >
          <Send />
          Mark as sent
        </Button>
      )}

      {status === "superseded" ? (
        <p className="rounded-md bg-muted px-3 py-2 text-sm text-muted-foreground">
          Replaced by a newer revision. The client can no longer accept this
          quote.
        </p>
      ) : (
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm text-muted-foreground">Status</span>
          <Select
            value={status}
            disabled={isPending}
            onValueChange={(value) => setStatus(value as ManualStatus)}
          >
            <SelectTrigger size="sm" className="w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {manualStatuses.map((value) => (
                <SelectItem key={value} value={value}>
                  {quotationStatusLabels[value]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      {projectId ? (
        <Button asChild variant="outline" className="w-full">
          <a href={`/studio/projects/${projectId}`}>Open project</a>
        </Button>
      ) : (
        <Button
          variant={status === "accepted" ? "default" : "outline"}
          className="w-full"
          disabled={isPending}
          onClick={() =>
            run<{ projectId: string }>(
              () =>
                apiClient.studio.quotations[":id"].convert.$post({
                  param: { id },
                }),
              {
                success: "Project created from quotation",
                onSuccess: ({ projectId: newId }) => {
                  posthog.capture("project_created_from_quotation", {
                    quotation_status: status,
                  });
                  router.push(`/studio/projects/${newId}` as Route);
                },
              },
            )
          }
        >
          <FolderPlus />
          Create project
        </Button>
      )}

      <ConfirmAction
        trigger={
          <Button
            variant="ghost"
            className="w-full text-muted-foreground hover:text-destructive"
          >
            <Trash2 />
            Delete quotation
          </Button>
        }
        title="Delete this quotation?"
        description="The client link stops working. A project created from it stays."
        success="Quotation deleted"
        request={() =>
          apiClient.studio.quotations[":id"].$delete({ param: { id } })
        }
        onDone={() => router.replace("/studio/quotations")}
      />
    </div>
  );
}
