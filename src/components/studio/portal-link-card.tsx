"use client";

import { Link2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { apiClient } from "@/lib/api-client";
import { ShareLink } from "./share-link";
import { useStudioAction } from "./studio-form";
import { StudioCard } from "./studio-ui";

export function PortalLinkCard({
  projectId,
  token: initialToken,
  clientName,
  clientPhone,
  studioName,
}: {
  projectId: string;
  token: string | null;
  clientName: string;
  clientPhone: string | null;
  studioName: string;
}) {
  const [token, setToken] = useState(initialToken);
  const { run, isPending } = useStudioAction();

  return (
    <StudioCard className="space-y-3 p-5">
      <div>
        <h2 className="font-semibold">Client portal</h2>
        <p className="mt-0.5 text-xs text-muted-foreground">
          One link for {clientName} to see the schedule, track deliverables and
          send requests.
        </p>
      </div>
      {token ? (
        <ShareLink
          path={`/portal/${token}`}
          phone={clientPhone}
          message={`Hi ${clientName}! Here's your ${studioName} portal: schedule, deliverables, and a place to send us requests.`}
        />
      ) : (
        <Button
          variant="outline"
          className="w-full"
          disabled={isPending}
          onClick={() =>
            run<{ token: string }>(
              () =>
                apiClient.studio.requests.portal[":id"].$post({
                  param: { id: projectId },
                }),
              { onSuccess: ({ token: created }) => setToken(created) },
            )
          }
        >
          <Link2 />
          Create portal link
        </Button>
      )}
    </StudioCard>
  );
}
