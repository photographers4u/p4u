"use client";

import {
  Check,
  Clapperboard,
  Image as ImageIcon,
  type LucideIcon,
  MessageCircle,
  MessageSquare,
  Plus,
  RotateCcw,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import type * as React from "react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { apiClient } from "@/lib/api-client";
import {
  daysSince,
  requestCategoryLabels,
  toOptions,
  whatsappLink,
} from "@/lib/studio";
import { cn } from "@/lib/utils";
import type { StudioClientRequestRecord } from "@/server/db/dal/studio-ops";
import type { RequestCategory } from "@/zod/schema/studio";
import { ConfirmAction } from "./confirm-action";
import { FormSheet } from "./form-sheet";
import {
  FormField,
  NONE,
  readText,
  SelectField,
  useStudioAction,
} from "./studio-form";
import { Pill } from "./studio-ui";

type Option = { id: string; name: string };

const categoryIcons: Record<RequestCategory, LucideIcon> = {
  photos: ImageIcon,
  video: Clapperboard,
  album: ImageIcon,
  other: MessageSquare,
};

function ageLabel(date: Date) {
  const days = daysSince(date);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  return `${days} days ago`;
}

export function RequestCard({
  request,
  project,
  members,
}: {
  request: StudioClientRequestRecord;
  project: { id: string; name: string; clientPhone: string | null } | null;
  members: Option[];
}) {
  const { run, isPending } = useStudioAction();
  const [editingRemark, setEditingRemark] = useState(false);
  const [remark, setRemark] = useState(request.remark ?? "");
  const Icon = categoryIcons[request.category];
  const waiting =
    request.status === "open" && daysSince(request.createdAt) >= 3;

  const update = (
    json: Parameters<
      (typeof apiClient.studio.requests)[":id"]["$patch"]
    >[0]["json"],
    success?: string,
  ) =>
    run(
      () =>
        apiClient.studio.requests[":id"].$patch({
          param: { id: request.id },
          json,
        }),
      { success },
    );

  return (
    <article
      className={cn(
        "flex flex-wrap gap-4 rounded-xl border border-l-4 bg-white p-4 shadow-xs",
        request.status === "done"
          ? "border-slate-200 border-l-slate-300"
          : waiting
            ? "border-slate-200 border-l-red-400"
            : "border-slate-200 border-l-primary",
      )}
    >
      <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
        <Icon className="size-4" />
      </span>

      <div className="min-w-0 flex-1 space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          {project ? (
            <Link
              href={`/studio/projects/${project.id}`}
              className="font-semibold text-slate-950 hover:text-primary"
            >
              {project.name}
            </Link>
          ) : (
            <span className="font-semibold">Deleted project</span>
          )}
          <Pill className="bg-slate-100 text-slate-600 ring-slate-500/10">
            {requestCategoryLabels[request.category]}
          </Pill>
          <span
            className={cn(
              "text-xs",
              waiting ? "font-medium text-red-600" : "text-muted-foreground",
            )}
          >
            {ageLabel(request.createdAt)}
            {request.origin === "studio" && " · logged by you"}
          </span>
        </div>
        <p className="text-sm text-slate-800">“{request.message}”</p>

        {editingRemark ? (
          <div className="space-y-2">
            <Textarea
              value={remark}
              onChange={(e) => setRemark(e.target.value)}
              rows={2}
              maxLength={1000}
              placeholder="Internal note, only your team sees this"
              autoFocus
            />
            <div className="flex gap-2">
              <Button
                size="sm"
                disabled={isPending}
                onClick={async () => {
                  const ok = await update({ remark: remark.trim() || null });
                  if (ok) setEditingRemark(false);
                }}
              >
                Save note
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setRemark(request.remark ?? "");
                  setEditingRemark(false);
                }}
              >
                Cancel
              </Button>
            </div>
          </div>
        ) : request.remark ? (
          <button
            type="button"
            onClick={() => setEditingRemark(true)}
            className="block w-full rounded-lg bg-amber-50 px-3 py-2 text-left text-xs text-amber-900 hover:bg-amber-100"
          >
            <span className="font-medium">Note:</span> {request.remark}
          </button>
        ) : null}

        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={request.assignedTo ?? NONE}
            disabled={isPending}
            onValueChange={(value) =>
              update({ assignedTo: value === NONE ? null : value })
            }
          >
            <SelectTrigger size="sm" className="h-7 w-fit min-w-32 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>Unassigned</SelectItem>
              {members.map((member) => (
                <SelectItem key={member.id} value={member.id}>
                  {member.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {!editingRemark && !request.remark && (
            <Button
              size="xs"
              variant="ghost"
              onClick={() => setEditingRemark(true)}
            >
              <Plus />
              Internal note
            </Button>
          )}
        </div>
      </div>

      <div className="flex w-full flex-row gap-2 sm:w-36 sm:flex-col">
        {project?.clientPhone && (
          <Button
            asChild
            size="sm"
            className="flex-1 bg-emerald-600 text-white hover:bg-emerald-700 sm:flex-none"
          >
            <a
              href={whatsappLink(
                project.clientPhone,
                `Hi! About your request: "${request.message}" — `,
              )}
              target="_blank"
              rel="noreferrer"
            >
              <MessageCircle />
              Reply
            </a>
          </Button>
        )}
        {request.status === "open" ? (
          <Button
            size="sm"
            variant="outline"
            className="flex-1 sm:flex-none"
            disabled={isPending}
            onClick={() => update({ status: "done" }, "Marked done")}
          >
            <Check />
            Mark done
          </Button>
        ) : (
          <Button
            size="sm"
            variant="outline"
            className="flex-1 sm:flex-none"
            disabled={isPending}
            onClick={() => update({ status: "open" }, "Reopened")}
          >
            <RotateCcw />
            Reopen
          </Button>
        )}
        <ConfirmAction
          trigger={
            <Button
              size="sm"
              variant="ghost"
              className="text-muted-foreground hover:text-destructive"
            >
              <Trash2 />
              Delete
            </Button>
          }
          title="Delete this request?"
          description="It's removed from your inbox and the client's portal."
          success="Request deleted"
          request={() =>
            apiClient.studio.requests[":id"].$delete({
              param: { id: request.id },
            })
          }
        />
      </div>
    </article>
  );
}

export function LogRequestSheet({
  projects,
  defaultProjectId,
  trigger,
}: {
  projects: Option[];
  defaultProjectId?: string;
  trigger: React.ReactNode;
}) {
  return (
    <FormSheet
      trigger={trigger}
      title="Log a client request"
      description="Got a request on WhatsApp or a call? Log it so it's tracked."
      submitLabel="Add request"
      success="Request logged"
      submit={(data) => {
        const json = {
          projectId: readText(data, "projectId"),
          category: readText(data, "category") as RequestCategory,
          message: readText(data, "message"),
        };
        return () => apiClient.studio.requests.$post({ json });
      }}
    >
      <SelectField
        name="projectId"
        label="Project"
        required
        options={projects.map((p) => ({ value: p.id, label: p.name }))}
        defaultValue={defaultProjectId}
      />
      <SelectField
        name="category"
        label="About"
        options={toOptions(requestCategoryLabels)}
        defaultValue="photos"
      />
      <FormField label="What did they ask for?" required>
        {(id) => (
          <Textarea
            id={id}
            name="message"
            required
            rows={4}
            maxLength={1000}
            placeholder="More black & white couple portraits in the album"
          />
        )}
      </FormField>
    </FormSheet>
  );
}
