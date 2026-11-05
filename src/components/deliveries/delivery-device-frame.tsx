import type * as React from "react";
import { cn } from "@/lib/utils";

export type PreviewDevice = "mobile" | "desktop";

/**
 * Phone or browser-window frame around a live page preview. The content
 * scrolls inside the frame, and the page lays itself out against the
 * frame's width (container queries), so both previews are faithful.
 */
export function DeliveryDeviceFrame({
  device,
  className,
  children,
}: {
  device: PreviewDevice;
  className?: string;
  children: React.ReactNode;
}) {
  if (device === "desktop") {
    return (
      <div
        className={cn(
          "flex w-full flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl shadow-slate-900/10",
          className,
        )}
      >
        <div className="flex h-8 shrink-0 items-center gap-1.5 border-b border-slate-200 bg-slate-50 px-3">
          <span className="size-2.5 rounded-full bg-slate-300" />
          <span className="size-2.5 rounded-full bg-slate-300" />
          <span className="size-2.5 rounded-full bg-slate-300" />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto [scrollbar-width:thin]">
          {children}
        </div>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "relative mx-auto w-[min(100%,375px)] overflow-hidden rounded-[3rem] border-[10px] border-slate-900 bg-white shadow-xl shadow-slate-900/15",
        className,
      )}
    >
      <div className="pointer-events-none absolute top-2 left-1/2 z-10 h-6 w-28 -translate-x-1/2 rounded-full bg-slate-900" />
      <div className="h-full overflow-y-auto [scrollbar-width:none]">
        {children}
      </div>
    </div>
  );
}
