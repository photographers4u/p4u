"use client";

import { Check, Share2 } from "lucide-react";
import posthog from "posthog-js";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Shares a public profile: the native share sheet where available (mobile),
 * otherwise copies the clean profile link to the clipboard.
 */
export function ShareProfileButton({
  path,
  title,
  showLabel = false,
  className,
}: {
  /** Site-relative path, e.g. `/p/jane-doe`. */
  path: string;
  title: string;
  showLabel?: boolean;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);

  async function handleShare() {
    const url = new URL(path, window.location.origin).toString();

    if (navigator.share && window.matchMedia("(pointer: coarse)").matches) {
      try {
        await navigator.share({ title, url });
        posthog.capture("profile_shared", { method: "native_share", path });
      } catch {
        // User closed the share sheet.
      }
      return;
    }

    try {
      await navigator.clipboard.writeText(url);
      posthog.capture("profile_shared", { method: "copy_link", path });
      setCopied(true);
      toast.success("Profile link copied");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Couldn't copy the link.");
    }
  }

  const Icon = copied ? Check : Share2;

  return (
    <Button
      type="button"
      variant="outline"
      size={showLabel ? "default" : "icon-lg"}
      className={cn("rounded-full", showLabel && "px-5", className)}
      onClick={handleShare}
      aria-label="Share profile"
    >
      <Icon className={showLabel ? "size-3.5" : "size-4"} />
      {showLabel ? "Share" : null}
    </Button>
  );
}
