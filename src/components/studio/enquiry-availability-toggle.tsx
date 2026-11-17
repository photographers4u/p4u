"use client";

import { apiClient } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { useStudioAction } from "./studio-form";

/**
 * Lets a photographer pause or resume new enquiries from their p4u profile
 * and Studio landing page. Existing enquiries and projects are unaffected.
 */
export function EnquiryAvailabilityToggle({
  acceptingEnquiries,
}: {
  acceptingEnquiries: boolean;
}) {
  const { run, isPending } = useStudioAction();

  const toggle = () =>
    run(
      () =>
        apiClient.studio["enquiry-availability"].$patch({
          json: { acceptingEnquiries: !acceptingEnquiries },
        }),
      {
        success: acceptingEnquiries
          ? "Enquiries paused. Clients can't send new ones until you turn this back on."
          : "You're open for enquiries again.",
      },
    );

  return (
    <button
      type="button"
      role="switch"
      aria-checked={acceptingEnquiries}
      disabled={isPending}
      onClick={toggle}
      className={cn(
        "inline-flex h-9 items-center gap-2.5 rounded-full border bg-white pr-3.5 pl-1.5 text-sm font-medium transition-colors disabled:opacity-60",
        acceptingEnquiries
          ? "border-emerald-200 text-emerald-800 hover:bg-emerald-50"
          : "border-slate-200 text-slate-600 hover:bg-slate-50",
      )}
    >
      <span
        aria-hidden
        className={cn(
          "relative h-6 w-10 shrink-0 rounded-full transition-colors",
          acceptingEnquiries ? "bg-emerald-500" : "bg-slate-300",
        )}
      >
        <span
          className={cn(
            "absolute top-0.5 left-0.5 size-5 rounded-full bg-white shadow-sm transition-transform",
            acceptingEnquiries && "translate-x-4",
          )}
        />
      </span>
      {acceptingEnquiries ? "Open for enquiries" : "Enquiries paused"}
    </button>
  );
}
