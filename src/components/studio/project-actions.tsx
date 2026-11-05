"use client";

import { Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { apiClient } from "@/lib/api-client";
import { ConfirmAction } from "./confirm-action";

export function DeleteProjectButton({
  id,
  name,
  redirectTo,
}: {
  id: string;
  name: string;
  redirectTo?: string;
}) {
  const router = useRouter();

  return (
    <ConfirmAction
      trigger={
        redirectTo ? (
          <Button variant="outline" className="text-destructive">
            <Trash2 />
            Delete
          </Button>
        ) : (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Delete project"
            className="text-muted-foreground hover:text-destructive"
          >
            <Trash2 />
          </Button>
        )
      }
      title={`Delete ${name}?`}
      description="The project and all of its events and crew assignments are removed. Consider archiving instead."
      success="Project deleted"
      request={() =>
        apiClient.studio.projects[":id"].$delete({ param: { id } })
      }
      onDone={() => {
        if (redirectTo) router.replace(redirectTo as "/studio/projects");
      }}
    />
  );
}

export function DeleteEventButton({
  projectId,
  eventId,
  name,
}: {
  projectId: string;
  eventId: string;
  name: string;
}) {
  return (
    <ConfirmAction
      trigger={
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`Delete ${name}`}
          className="text-muted-foreground hover:text-destructive"
        >
          <Trash2 />
        </Button>
      }
      title={`Delete ${name}?`}
      description="The event and its crew assignments are removed from this project."
      success="Event deleted"
      request={() =>
        apiClient.studio.projects[":id"].events[":eventId"].$delete({
          param: { id: projectId, eventId },
        })
      }
    />
  );
}
