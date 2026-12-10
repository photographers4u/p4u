"use client";

import { Check, MessageSquare } from "lucide-react";
import { useRouter } from "next/navigation";
import posthog from "posthog-js";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { apiClient } from "@/lib/api-client";
import { readApiResponse } from "@/lib/api-response";

export function PublicQuoteResponse({ token }: { token: string }) {
  const router = useRouter();
  const [mode, setMode] = useState<"idle" | "changes">("idle");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);

  async function respond(action: "accept" | "changes" | "decline") {
    setPending(true);
    try {
      const response = await apiClient["studio-public"].quotes[
        ":token"
      ].respond.$post({
        param: { token },
        json: { action, message: message.trim() || null },
      });
      const { errorMessage } = await readApiResponse(response);
      if (!response.ok) {
        toast.error(errorMessage ?? "Something went wrong.");
        return;
      }
      posthog.capture("quotation_responded", { action });
      toast.success(
        action === "accept"
          ? "Accepted! Your photographer will be in touch."
          : action === "changes"
            ? "Sent. Your photographer will update the quotation."
            : "Thanks for letting them know.",
      );
      router.refresh();
    } catch {
      toast.error("Network error. Please try again.");
    } finally {
      setPending(false);
    }
  }

  if (mode === "changes") {
    return (
      <div className="space-y-3">
        <Textarea
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          rows={4}
          maxLength={1000}
          placeholder="e.g. Could you add a pre-wedding shoot and drop the drone?"
          autoFocus
        />
        <div className="flex gap-2">
          <Button
            className="flex-1"
            disabled={pending || !message.trim()}
            onClick={() => respond("changes")}
          >
            Send request
          </Button>
          <Button variant="outline" onClick={() => setMode("idle")}>
            Back
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <Button
        className="h-11 w-full bg-emerald-600 text-base text-white hover:bg-emerald-700"
        disabled={pending}
        onClick={() => respond("accept")}
      >
        <Check />
        Accept quotation
      </Button>
      <Button
        variant="outline"
        className="h-11 w-full"
        disabled={pending}
        onClick={() => setMode("changes")}
      >
        <MessageSquare />
        Ask for changes
      </Button>
      <button
        type="button"
        disabled={pending}
        onClick={() => respond("decline")}
        className="w-full py-2 text-xs text-muted-foreground hover:text-foreground"
      >
        Not going ahead
      </button>
    </div>
  );
}
