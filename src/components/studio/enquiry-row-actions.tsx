"use client";

import { ArrowRight, FileText, FolderOpen, Pencil, Trash2 } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { apiClient } from "@/lib/api-client";
import { enquiryStatusLabels, enquiryStatusStyles } from "@/lib/studio";
import { cn } from "@/lib/utils";
import type {
  StudioEnquiryRecord,
  StudioMemberRecord,
} from "@/server/db/dal/studio";
import { type EnquiryStatus, enquiryStatusValues } from "@/zod/schema/studio";
import { ConfirmAction } from "./confirm-action";
import { EnquirySheet } from "./enquiry-sheet";
import { useStudioAction } from "./studio-form";

export function EnquiryStatusSelect({
  enquiry,
}: {
  enquiry: StudioEnquiryRecord;
}) {
  const { run, isPending } = useStudioAction();
  const style = enquiryStatusStyles[enquiry.status];

  return (
    <Select
      value={enquiry.status}
      disabled={isPending}
      onValueChange={(status) =>
        run(() =>
          apiClient.studio.enquiries[":id"].status.$patch({
            param: { id: enquiry.id },
            json: { status: status as EnquiryStatus },
          }),
        )
      }
    >
      <SelectTrigger
        size="sm"
        className={cn(
          "h-7 w-fit gap-1.5 rounded-full border-0 px-2.5 text-xs font-medium ring-1 ring-inset",
          style.pill,
        )}
      >
        <span className={cn("size-1.5 rounded-full", style.dot)} />
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {enquiryStatusValues.map((status) => (
          <SelectItem key={status} value={status}>
            {enquiryStatusLabels[status]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function EnquiryRowActions({
  enquiry,
  members,
}: {
  enquiry: StudioEnquiryRecord;
  members: Pick<StudioMemberRecord, "id" | "name">[];
}) {
  const router = useRouter();
  const { run, isPending } = useStudioAction();

  return (
    <div className="flex items-center justify-end gap-1">
      {enquiry.projectId ? (
        <Button asChild variant="outline" size="sm">
          <Link href={`/studio/projects/${enquiry.projectId}` as Route}>
            <FolderOpen />
            Project
          </Link>
        </Button>
      ) : (
        enquiry.status !== "lost" && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="outline"
                size="sm"
                disabled={isPending}
                onClick={() =>
                  run<{ projectId: string }>(
                    () =>
                      apiClient.studio.enquiries[":id"].convert.$post({
                        param: { id: enquiry.id },
                      }),
                    {
                      success: "Booked! Project created.",
                      onSuccess: ({ projectId }) =>
                        router.push(`/studio/projects/${projectId}` as Route),
                    },
                  )
                }
              >
                Book
                <ArrowRight />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Mark booked and create a project</TooltipContent>
          </Tooltip>
        )
      )}
      {!enquiry.projectId && enquiry.status !== "lost" && (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button asChild variant="ghost" size="icon-sm">
              <Link
                href={`/studio/quotations/new?enquiry=${enquiry.id}` as Route}
                aria-label="Create quotation"
              >
                <FileText />
              </Link>
            </Button>
          </TooltipTrigger>
          <TooltipContent>Create a quotation</TooltipContent>
        </Tooltip>
      )}
      <EnquirySheet
        enquiry={enquiry}
        members={members}
        trigger={
          <Button variant="ghost" size="icon-sm" aria-label="Edit enquiry">
            <Pencil />
          </Button>
        }
      />
      <ConfirmAction
        trigger={
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Delete enquiry"
            className="text-muted-foreground hover:text-destructive"
          >
            <Trash2 />
          </Button>
        }
        title={`Delete enquiry from ${enquiry.name}?`}
        description="The enquiry is removed for good. Any project already created from it stays."
        success="Enquiry deleted"
        request={() =>
          apiClient.studio.enquiries[":id"].$delete({
            param: { id: enquiry.id },
          })
        }
      />
    </div>
  );
}
