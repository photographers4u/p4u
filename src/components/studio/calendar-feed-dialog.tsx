"use client";

import { CalendarPlus, Copy, Loader2, RotateCcw } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { apiClient } from "@/lib/api-client";
import { readApiResponse } from "@/lib/api-response";

/** Private iCal link so shoots show up in Google / Apple Calendar. */
export function CalendarFeedDialog() {
  const [url, setUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function load(reset: boolean) {
    setLoading(true);
    try {
      const response = reset
        ? await apiClient.studio["calendar-feed"].reset.$post()
        : await apiClient.studio["calendar-feed"].$post();
      const { payload, errorMessage } = await readApiResponse<{ url: string }>(
        response,
      );
      if (!response.ok || !payload?.url) {
        toast.error(errorMessage ?? "Couldn't load the calendar link.");
        return;
      }
      setUrl(payload.url);
      if (reset)
        toast.success("New link created. The old one stopped working.");
    } catch {
      toast.error("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Dialog onOpenChange={(open) => open && !url && void load(false)}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <CalendarPlus />
          Add to calendar
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogTitle>Subscribe in your calendar</DialogTitle>
        <DialogDescription>
          Every shoot, with venue and crew, in Google Calendar, Apple Calendar
          or Outlook. It updates on its own as you change the schedule.
        </DialogDescription>

        {url ? (
          <div className="space-y-4">
            <div className="flex gap-2">
              <Input readOnly value={url} onFocus={(e) => e.target.select()} />
              <Button
                variant="outline"
                size="icon"
                aria-label="Copy link"
                onClick={() =>
                  navigator.clipboard
                    .writeText(url)
                    .then(() => toast.success("Link copied"))
                }
              >
                <Copy />
              </Button>
            </div>
            <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
              <li>
                <span className="font-medium text-foreground">Google:</span>{" "}
                Other calendars → From URL → paste the link.
              </li>
              <li>
                <span className="font-medium text-foreground">iPhone/Mac:</span>{" "}
                Calendar → New calendar subscription → paste the link.
              </li>
            </ul>
            <div className="flex items-center justify-between gap-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
              Anyone with this link can see your schedule.
              <Button
                variant="ghost"
                size="sm"
                disabled={loading}
                onClick={() => void load(true)}
              >
                <RotateCcw />
                Reset link
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex justify-center py-6">
            <Loader2 className="size-5 animate-spin text-muted-foreground" />
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
