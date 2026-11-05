"use client";

import { useRouter } from "next/navigation";
import type * as React from "react";
import { useId, useState } from "react";
import { toast } from "sonner";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { readApiResponse } from "@/lib/api-response";
import { cn } from "@/lib/utils";

export { toOptions } from "@/lib/studio";

/** Sentinel for "no value" in Radix selects (which reject empty strings). */
export const NONE = "__none__";

export function FormField({
  label,
  required,
  className,
  children,
  hint,
}: {
  label: string;
  required?: boolean;
  className?: string;
  hint?: string;
  children: (id: string) => React.ReactNode;
}) {
  const id = useId();

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <Label htmlFor={id} className="text-xs font-medium text-slate-700">
        {label}
        {required && <span className="text-destructive">*</span>}
      </Label>
      {children(id)}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function SelectField({
  name,
  label,
  options,
  defaultValue,
  required,
  className,
  noneLabel,
}: {
  name: string;
  label: string;
  options: { value: string; label: string }[];
  defaultValue?: string | null;
  required?: boolean;
  className?: string;
  /** Adds a leading "no value" option, submitted as `NONE`. */
  noneLabel?: string;
}) {
  return (
    <FormField label={label} required={required} className={className}>
      {(id) => (
        <Select
          name={name}
          defaultValue={defaultValue ?? (noneLabel ? NONE : options[0]?.value)}
        >
          <SelectTrigger id={id} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {noneLabel && <SelectItem value={NONE}>{noneLabel}</SelectItem>}
            {options.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </FormField>
  );
}

export function readText(data: FormData, key: string) {
  const value = data.get(key);
  return typeof value === "string" ? value.trim() : "";
}

/** Parses "2,00,000" style amounts; blank -> null. */
export function readNumber(data: FormData, key: string) {
  const raw = readText(data, key).replace(/[,\s₹]/g, "");
  if (!raw) return null;
  const value = Number(raw);
  return Number.isFinite(value) ? Math.round(value) : null;
}

export function readOptionalSelect(data: FormData, key: string) {
  const value = readText(data, key);
  return value && value !== NONE ? value : null;
}

/**
 * Runs an API mutation with toast feedback, then refreshes the server
 * components so the screen reflects the new data.
 */
export function useStudioAction() {
  const router = useRouter();
  const [isPending, setIsPending] = useState(false);

  async function run<TPayload = unknown>(
    request: () => Promise<Response>,
    options: {
      success?: string;
      error?: string;
      onSuccess?: (payload: TPayload) => void;
    } = {},
  ) {
    setIsPending(true);

    try {
      const response = await request();
      const { errorMessage, payload } =
        await readApiResponse<TPayload>(response);

      if (!response.ok) {
        toast.error(errorMessage ?? options.error ?? "Something went wrong.");
        return false;
      }

      if (options.success) toast.success(options.success);
      options.onSuccess?.(payload as TPayload);
      router.refresh();
      return true;
    } catch {
      toast.error("Network error. Please try again.");
      return false;
    } finally {
      setIsPending(false);
    }
  }

  return { run, isPending };
}
