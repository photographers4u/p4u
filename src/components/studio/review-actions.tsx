"use client";

import { Loader2, MessageSquareQuote, Star } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ShareLink } from "@/components/studio/share-link";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { apiClient } from "@/lib/api-client";
import { readApiResponse } from "@/lib/api-response";

/**
 * "Ask for a review": creates the project's one review link, emails it when
 * the client has an email, and offers a WhatsApp share.
 */
export function RequestReviewButton({
  projectId,
  clientName,
  clientPhone,
  studioName,
  existing,
  size = "sm",
}: {
  projectId: string;
  clientName: string;
  clientPhone: string | null;
  studioName: string;
  existing: { path: string; status: string } | null;
  size?: "sm" | "default";
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState(existing);

  if (existing?.status && existing.status !== "requested") {
    return (
      <Button asChild variant="outline" size={size}>
        <a href="/studio/reviews">
          <Star className="fill-amber-400 text-amber-400" />
          Reviewed
        </a>
      </Button>
    );
  }

  async function request() {
    setPending(true);
    try {
      const response = await apiClient.studio.reviews.request[":id"].$post({
        param: { id: projectId },
      });
      const { errorMessage, payload } = await readApiResponse<{
        path: string;
        emailed: boolean;
        status: string;
      }>(response);
      if (!response.ok || !payload) {
        toast.error(errorMessage ?? "Couldn't create the review link.");
        return;
      }
      setResult({ path: payload.path, status: payload.status });
      if (payload.emailed) toast.success(`Emailed ${clientName} the link`);
      setOpen(true);
      router.refresh();
    } catch {
      toast.error("Network error. Please try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <Button
        variant="outline"
        size={size}
        disabled={pending}
        onClick={() => (result ? setOpen(true) : void request())}
      >
        {pending ? <Loader2 className="animate-spin" /> : <Star />}
        Ask for a review
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogTitle>Ask {clientName} for a review</DialogTitle>
          <DialogDescription>
            Their review goes live on your Photographers4U profile. The link
            works once.
          </DialogDescription>
          {result && (
            <ShareLink
              path={result.path}
              phone={clientPhone}
              message={`Hi ${clientName}, thank you for choosing ${studioName}! It would mean a lot if you could leave us a quick review:`}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Public thank-you reply under a review. */
export function ReviewReply({
  id,
  reply,
}: {
  id: string;
  reply: string | null;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(reply ?? "");
  const [pending, setPending] = useState(false);

  async function save(next: string | null) {
    setPending(true);
    try {
      const response = await apiClient.studio.reviews[":id"].reply.$put({
        param: { id },
        json: { reply: next },
      });
      const { errorMessage } = await readApiResponse(response);
      if (!response.ok) {
        toast.error(errorMessage ?? "Couldn't save the reply.");
        return;
      }
      toast.success(next ? "Reply posted" : "Reply removed");
      setEditing(false);
      router.refresh();
    } catch {
      toast.error("Network error. Please try again.");
    } finally {
      setPending(false);
    }
  }

  if (!editing) {
    return reply ? (
      <div className="rounded-lg bg-slate-50 p-3 text-sm">
        <p className="text-xs font-medium text-slate-500">Your reply</p>
        <p className="mt-1 whitespace-pre-line text-slate-700">{reply}</p>
        <div className="mt-2 flex gap-3 text-xs">
          <button
            type="button"
            className="font-medium text-primary hover:underline"
            onClick={() => setEditing(true)}
          >
            Edit
          </button>
          <button
            type="button"
            className="text-muted-foreground hover:text-red-600"
            disabled={pending}
            onClick={() => save(null)}
          >
            Remove
          </button>
        </div>
      </div>
    ) : (
      <Button variant="ghost" size="sm" onClick={() => setEditing(true)}>
        <MessageSquareQuote />
        Reply
      </Button>
    );
  }

  return (
    <div className="space-y-2">
      <Textarea
        value={value}
        onChange={(e) => setValue(e.target.value.slice(0, 1000))}
        rows={3}
        placeholder="Thank you so much! It was a joy to shoot your wedding…"
        autoFocus
      />
      <div className="flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={() => setEditing(false)}>
          Cancel
        </Button>
        <Button
          size="sm"
          disabled={pending || !value.trim()}
          onClick={() => save(value.trim())}
        >
          {pending && <Loader2 className="animate-spin" />}
          Post reply
        </Button>
      </div>
    </div>
  );
}
