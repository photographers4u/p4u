"use client";

import { Check, Monitor, Smartphone } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { DELIVERY_THEMES } from "@/lib/delivery";
import { cn } from "@/lib/utils";
import {
  type DeliveryBlock,
  type DeliveryDesign,
  type DeliveryTheme,
  deliveryThemeValues,
} from "@/zod/schema/studio-delivery";
import {
  DeliveryDeviceFrame,
  type PreviewDevice,
} from "./delivery-device-frame";
import { DeliveryPageView } from "./delivery-page-view";

/** Side-by-side previews of every theme using the page's own content. */
export function DeliveryThemePicker({
  open,
  onOpenChange,
  current,
  name,
  studioName,
  design,
  blocks,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  current: DeliveryTheme;
  name: string;
  studioName: string;
  design: DeliveryDesign;
  blocks: DeliveryBlock[];
  onConfirm: (theme: DeliveryTheme) => void;
}) {
  const [selected, setSelected] = useState(current);
  const [device, setDevice] = useState<PreviewDevice>("mobile");

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) setSelected(current);
        onOpenChange(next);
      }}
    >
      <DialogContent className="flex max-h-[92svh] max-w-[min(96vw,72rem)] flex-col gap-0 p-0 sm:max-w-[min(96vw,72rem)]">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 p-5">
          <div>
            <DialogTitle>Change theme</DialogTitle>
            <DialogDescription className="mt-1.5">
              Previews use your own content. Save the page to apply it for your
              client.
            </DialogDescription>
          </div>
          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
              {(["mobile", "desktop"] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setDevice(value)}
                  className={cn(
                    "flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm transition-colors",
                    device === value
                      ? "bg-slate-950 text-white"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {value === "mobile" ? (
                    <Smartphone className="size-4" />
                  ) : (
                    <Monitor className="size-4" />
                  )}
                  {value === "mobile" ? "Mobile" : "Desktop"}
                </button>
              ))}
            </div>
            <Button
              onClick={() => {
                onConfirm(selected);
                onOpenChange(false);
              }}
            >
              Use {DELIVERY_THEMES[selected].label}
            </Button>
          </div>
        </div>

        <div
          className={cn(
            "grid min-h-0 flex-1 gap-6 overflow-y-auto bg-slate-50 p-6",
            device === "mobile" ? "md:grid-cols-3" : "grid-cols-1",
          )}
        >
          {deliveryThemeValues.map((theme) => (
            <button
              key={theme}
              type="button"
              onClick={() => setSelected(theme)}
              className="group space-y-3 text-left"
            >
              <div
                className={cn(
                  "rounded-[3.4rem] p-1.5 transition",
                  device === "desktop" && "rounded-2xl",
                  selected === theme
                    ? "ring-2 ring-primary"
                    : "ring-1 ring-transparent group-hover:ring-slate-300",
                )}
              >
                <DeliveryDeviceFrame
                  device={device}
                  className={cn(
                    "pointer-events-none",
                    device === "mobile" ? "h-[560px]" : "h-[420px]",
                  )}
                >
                  <DeliveryPageView
                    name={name}
                    studioName={studioName}
                    theme={theme}
                    design={{
                      ...design,
                      font: DELIVERY_THEMES[theme].font,
                      hue: DELIVERY_THEMES[theme].hue,
                    }}
                    blocks={blocks}
                  />
                </DeliveryDeviceFrame>
              </div>
              <div className="flex items-start gap-2 px-2">
                <span
                  className={cn(
                    "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border",
                    selected === theme
                      ? "border-primary bg-primary text-white"
                      : "border-slate-300",
                  )}
                >
                  {selected === theme && <Check className="size-3" />}
                </span>
                <div>
                  <p className="text-sm font-semibold">
                    {DELIVERY_THEMES[theme].label}
                    {theme === current && (
                      <span className="ml-2 text-xs font-normal text-muted-foreground">
                        Current
                      </span>
                    )}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {DELIVERY_THEMES[theme].description}
                  </p>
                </div>
              </div>
            </button>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
