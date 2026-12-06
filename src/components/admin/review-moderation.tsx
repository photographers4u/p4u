"use client";

import { Eye, EyeOff, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { apiClient } from "@/lib/api-client";
import { readApiResponse } from "@/lib/api-response";

/** Hide a review (with a reason the photographer sees) or restore it. */
export function ReviewModeration({
  id,
  status,
}: {
  id: string;
  status: "published" | "hidden" | "requested";
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  async function setStatus(next: "published" | "hidden") {
    const reason =
      next === "hidden"
        ? window.prompt("Why hide this review? (the photographer sees this)")
        : null;
    if (next === "hidden" && reason === null) return;
    setPending(true);
    try {
      const response = await apiClient.admin.reviews[":id"].$patch({
        param: { id },
        json: { status: next, reason: reason?.trim() || null },
      });
      const { errorMessage } = await readApiResponse(response);
      if (!response.ok) {
        toast.error(errorMessage ?? "Couldn't update the review.");
        return;
      }
      toast.success(next === "hidden" ? "Review hidden" : "Review restored");
      router.refresh();
    } catch {
      toast.error("Network error. Please try again.");
    } finally {
      setPending(false);
    }
  }

  if (status === "requested") return null;
  return status === "published" ? (
    <Button
      variant="outline"
      size="sm"
      disabled={pending}
      onClick={() => setStatus("hidden")}
    >
      {pending ? <Loader2 className="animate-spin" /> : <EyeOff />}
      Hide
    </Button>
  ) : (
    <Button
      variant="outline"
      size="sm"
      disabled={pending}
      onClick={() => setStatus("published")}
    >
      {pending ? <Loader2 className="animate-spin" /> : <Eye />}
      Restore
    </Button>
  );
}
