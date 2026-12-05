"use client";

import { Pencil, Trash2 } from "lucide-react";
import type * as React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
  dateToKey,
  isTaskClientVisible,
  taskPriorityLabels,
  taskStatusLabels,
  taskStatusStyles,
  taskTypeLabels,
  toOptions,
} from "@/lib/studio";
import { cn } from "@/lib/utils";
import type { StudioTaskRecord } from "@/server/db/dal/studio-ops";
import {
  type TaskPriority,
  type TaskStatus,
  type TaskType,
  taskStatusValues,
} from "@/zod/schema/studio";
import { ConfirmAction } from "./confirm-action";
import { FormSheet } from "./form-sheet";
import {
  FormField,
  readOptionalSelect,
  readText,
  SelectField,
  useStudioAction,
} from "./studio-form";

type Option = { id: string; name: string };

export function TaskSheet({
  task,
  projects,
  members,
  defaultProjectId,
  trigger,
}: {
  task?: StudioTaskRecord;
  projects: Option[];
  members: Option[];
  defaultProjectId?: string;
  trigger: React.ReactNode;
}) {
  return (
    <FormSheet
      trigger={trigger}
      title={task ? "Edit task" : "Add task"}
      description="A deliverable or editing job: photo culling, film edit, album design…"
      submitLabel={task ? "Save changes" : "Add task"}
      success={task ? "Task updated" : "Task added"}
      submit={(data) => {
        const json = {
          projectId: readOptionalSelect(data, "projectId"),
          title: readText(data, "title"),
          type: readText(data, "type") as TaskType,
          assignedTo: readOptionalSelect(data, "assignedTo"),
          status: readText(data, "status") as TaskStatus,
          priority: readText(data, "priority") as TaskPriority,
          dueDate: readText(data, "dueDate"),
          notes: readText(data, "notes"),
          clientVisible: data.get("clientVisible") === "on",
        };
        return task
          ? () =>
              apiClient.studio.tasks[":id"].$patch({
                param: { id: task.id },
                json,
              })
          : () => apiClient.studio.tasks.$post({ json });
      }}
    >
      <FormField label="What needs to be done" required>
        {(id) => (
          <Input
            id={id}
            name="title"
            required
            maxLength={200}
            defaultValue={task?.title}
            placeholder="Edit wedding highlight film"
          />
        )}
      </FormField>
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          name="projectId"
          label="Project"
          options={projects.map((p) => ({ value: p.id, label: p.name }))}
          defaultValue={task ? task.projectId : defaultProjectId}
          noneLabel="Not tied to a project"
          className="sm:col-span-2"
        />
        <SelectField
          name="type"
          label="Deliverable"
          options={toOptions(taskTypeLabels)}
          defaultValue={task?.type ?? "photos"}
        />
        <SelectField
          name="assignedTo"
          label="Assigned to"
          options={members.map((m) => ({ value: m.id, label: m.name }))}
          defaultValue={task?.assignedTo}
          noneLabel="Unassigned"
        />
        <SelectField
          name="status"
          label="Status"
          options={toOptions(taskStatusLabels)}
          defaultValue={task?.status ?? "not_started"}
        />
        <SelectField
          name="priority"
          label="Priority"
          options={toOptions(taskPriorityLabels)}
          defaultValue={task?.priority ?? "none"}
        />
        <FormField label="Due date">
          {(id) => (
            <Input
              id={id}
              name="dueDate"
              type="date"
              defaultValue={task?.dueDate ? dateToKey(task.dueDate) : ""}
            />
          )}
        </FormField>
      </div>
      <FormField label="Notes">
        {(id) => (
          <Textarea
            id={id}
            name="notes"
            rows={3}
            maxLength={2000}
            defaultValue={task?.notes ?? ""}
            placeholder="Song choice, client preferences, delivery format…"
          />
        )}
      </FormField>
      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          name="clientVisible"
          defaultChecked={task ? isTaskClientVisible(task) : true}
          className="mt-0.5 size-4 accent-[var(--primary)]"
        />
        <span>
          Show on the client portal
          <span className="block text-xs text-muted-foreground">
            Clients see the title, status and due date. Leave off for internal
            jobs.
          </span>
        </span>
      </label>
    </FormSheet>
  );
}

export function TaskStatusSelect({ task }: { task: StudioTaskRecord }) {
  const { run, isPending } = useStudioAction();
  const style = taskStatusStyles[task.status];

  return (
    <Select
      value={task.status}
      disabled={isPending}
      onValueChange={(status) =>
        run(() =>
          apiClient.studio.tasks[":id"].status.$patch({
            param: { id: task.id },
            json: { status: status as TaskStatus },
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
        {taskStatusValues.map((status) => (
          <SelectItem key={status} value={status}>
            {taskStatusLabels[status]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function TaskRowActions({
  task,
  projects,
  members,
}: {
  task: StudioTaskRecord;
  projects: Option[];
  members: Option[];
}) {
  return (
    <div className="flex justify-end gap-1">
      <TaskSheet
        task={task}
        projects={projects}
        members={members}
        trigger={
          <Button variant="ghost" size="icon-sm" aria-label="Edit task">
            <Pencil />
          </Button>
        }
      />
      <ConfirmAction
        trigger={
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Delete task"
            className="text-muted-foreground hover:text-destructive"
          >
            <Trash2 />
          </Button>
        }
        title="Delete this task?"
        description={task.title}
        success="Task deleted"
        request={() =>
          apiClient.studio.tasks[":id"].$delete({ param: { id: task.id } })
        }
      />
    </div>
  );
}
