"use client";

import type * as React from "react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { useStudioAction } from "./studio-form";

/**
 * Side sheet (or centred dialog with `variant="dialog"`) holding a native form. `submit` turns the form data into an API
 * request; the sheet closes and the page refreshes when it succeeds.
 */
export function FormSheet<TPayload = unknown>({
  trigger,
  title,
  description,
  submitLabel,
  success,
  submit,
  onSuccess,
  children,
  variant = "sheet",
}: {
  variant?: "sheet" | "dialog";
  trigger: React.ReactNode;
  title: string;
  description?: string;
  submitLabel: string;
  success: string;
  submit: (data: FormData) => (() => Promise<Response>) | null;
  onSuccess?: (payload: TPayload) => void;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const { run, isPending } = useStudioAction();

  const onSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const request = submit(new FormData(event.currentTarget));
    if (!request) return;
    const ok = await run<TPayload>(request, { success, onSuccess });
    if (ok) setOpen(false);
  };

  const actions = (
    <>
      <Button
        type="button"
        variant="outline"
        onClick={() => setOpen(false)}
        disabled={isPending}
      >
        Cancel
      </Button>
      <Button type="submit" disabled={isPending}>
        {isPending ? "Saving…" : submitLabel}
      </Button>
    </>
  );

  if (variant === "dialog") {
    return (
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild>{trigger}</DialogTrigger>
        <DialogContent className="flex max-h-[90svh] max-w-[calc(100%-2rem)] flex-col gap-0 p-0 sm:max-w-2xl">
          <div className="space-y-1 border-b border-slate-200 px-6 py-4">
            <DialogTitle>{title}</DialogTitle>
            {description && (
              <DialogDescription>{description}</DialogDescription>
            )}
          </div>
          <form className="flex min-h-0 flex-1 flex-col" onSubmit={onSubmit}>
            <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-6 py-5">
              {children}
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-200 px-6 py-4">
              {actions}
            </div>
          </form>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>{trigger}</SheetTrigger>
      <SheetContent className="w-full gap-0 sm:max-w-lg">
        <SheetHeader className="border-b border-slate-200">
          <SheetTitle>{title}</SheetTitle>
          {description && <SheetDescription>{description}</SheetDescription>}
        </SheetHeader>
        <form className="flex min-h-0 flex-1 flex-col" onSubmit={onSubmit}>
          <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-4">
            {children}
          </div>
          <SheetFooter className="flex-row justify-end border-t border-slate-200">
            {actions}
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}
