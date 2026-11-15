"use client";

import { Check, Loader2, LogOut, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { apiClient } from "@/lib/api-client";
import { readApiResponse } from "@/lib/api-response";
import { ConfirmAction } from "./confirm-action";

/** Accept / decline buttons on a team invite (invitee side). */
export function TeamInviteActions({
  id,
  studioName,
}: {
  id: string;
  studioName: string;
}) {
  const router = useRouter();
  const [pending, setPending] = useState<"accept" | "decline" | null>(null);

  async function respond(accept: boolean) {
    setPending(accept ? "accept" : "decline");
    try {
      const response = await apiClient["studio-invites"][":id"].respond.$post({
        param: { id },
        json: { accept },
      });
      const { errorMessage } = await readApiResponse(response);
      if (!response.ok) {
        toast.error(errorMessage ?? "Couldn't respond to the invite.");
        return;
      }
      toast.success(
        accept ? `You've joined ${studioName}'s team` : "Invite declined",
      );
      router.refresh();
    } catch {
      toast.error("Network error. Please try again.");
    } finally {
      setPending(null);
    }
  }

  return (
    <div className="flex gap-2">
      <Button
        variant="outline"
        onClick={() => respond(false)}
        disabled={pending !== null}
      >
        {pending === "decline" ? <Loader2 className="animate-spin" /> : <X />}
        Decline
      </Button>
      <Button onClick={() => respond(true)} disabled={pending !== null}>
        {pending === "accept" ? (
          <Loader2 className="animate-spin" />
        ) : (
          <Check />
        )}
        Accept
      </Button>
    </div>
  );
}

export function LeaveTeamButton({
  id,
  studioName,
}: {
  id: string;
  studioName: string;
}) {
  return (
    <ConfirmAction
      trigger={
        <Button variant="ghost" size="sm" className="text-muted-foreground">
          <LogOut />
          Leave
        </Button>
      }
      title={`Leave ${studioName}'s team?`}
      description="They won't be able to assign you to new events. They'll keep the contact details you already shared."
      confirmLabel="Leave team"
      success="You've left the team"
      request={() =>
        apiClient["studio-invites"][":id"].leave.$post({ param: { id } })
      }
    />
  );
}
