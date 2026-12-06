"use client";

import { MessageSquareText } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import type { ProfileEnquiryConfig } from "@/server/services/studio-leads";
import { PublicEnquiryForm } from "./public-enquiry-form";

/**
 * "Enquire" on a public p4u profile. The popup mirrors the photographer's
 * Studio landing page settings, and leads go straight into their Studio
 * Enquiries, tagged as coming from Photographers4U.
 */
export function ProfileEnquiryButton({
  photographerId,
  photographerName,
  config,
  className,
  eventDate,
  label = "Enquire",
}: {
  photographerId: string;
  photographerName: string;
  config: ProfileEnquiryConfig;
  className?: string;
  eventDate?: string;
  label?: string;
}) {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button className={cn("rounded-full px-5", className)}>
          <MessageSquareText className="size-3.5" />
          {label}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90svh] max-w-[calc(100%-2rem)] gap-0 overflow-y-auto p-0 sm:max-w-md">
        {config.coverUrl ? (
          <div className="aspect-[16/9] w-full overflow-hidden bg-slate-100">
            {/* biome-ignore lint/performance/noImgElement: user-supplied remote cover */}
            <img
              src={config.coverUrl}
              alt=""
              className="h-full w-full object-cover"
            />
          </div>
        ) : null}
        <div className="space-y-4 p-6">
          <div className="space-y-1">
            <p className="text-xs font-medium uppercase tracking-wider text-primary">
              {photographerName}
            </p>
            <DialogTitle className="text-xl">{config.headline}</DialogTitle>
            <DialogDescription className={cn(!config.subtext && "sr-only")}>
              {config.subtext || `Send an enquiry to ${photographerName}.`}
            </DialogDescription>
          </div>
          <PublicEnquiryForm
            target={{ kind: "profile", photographerId }}
            fields={config.fields}
            buttonLabel={config.buttonLabel}
            thankYou={config.thankYou}
            defaultEventDate={eventDate}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}
