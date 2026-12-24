"use client";

import { LoaderCircle, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { apiClient } from "@/lib/api-client";
import { readApiResponse } from "@/lib/api-response";

/** Stops a scheduled notification before it goes out. */
export function CancelBroadcastButton({ id }: { id: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function cancel() {
    if (!window.confirm("Cancel this scheduled notification?")) return;
    setBusy(true);
    try {
      const response = await apiClient.admin.notifications[":id"].cancel.$post({
        param: { id },
      });
      const { errorMessage } = await readApiResponse(response);
      if (!response.ok) {
        toast.error(errorMessage ?? "Couldn't cancel it.");
      } else {
        toast.success("Scheduled notification cancelled");
      }
      router.refresh();
    } catch {
      toast.error("Network error. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button variant="outline" size="sm" onClick={cancel} disabled={busy}>
      {busy ? <LoaderCircle className="animate-spin" /> : <X />}
      Cancel
    </Button>
  );
}

/** Re-reads the page every few seconds while a send is in progress. */
export function RefreshWhileSending({ active }: { active: boolean }) {
  const router = useRouter();

  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => router.refresh(), 4000);
    return () => window.clearInterval(timer);
  }, [active, router]);

  return null;
}
