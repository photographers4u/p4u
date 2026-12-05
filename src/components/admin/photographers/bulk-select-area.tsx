"use client";

import { Check, LoaderCircle, Star, StarOff, X } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { apiClient } from "@/lib/api-client";

type BulkAction = "approve" | "feature" | "unfeature";

const ACTION_COPY: Record<
  BulkAction,
  { label: string; confirm: (n: number) => string; detail: string }
> = {
  approve: {
    label: "Approve",
    confirm: (n) => `Approve ${n} photographer${n === 1 ? "" : "s"}?`,
    detail:
      "Each goes live with a verified badge and gets an email. Profiles that are not waiting for review or are missing required details are skipped.",
  },
  feature: {
    label: "Feature",
    confirm: (n) => `Feature ${n} photographer${n === 1 ? "" : "s"}?`,
    detail: "They will appear in the homepage Featured carousel.",
  },
  unfeature: {
    label: "Unfeature",
    confirm: (n) =>
      `Remove ${n} photographer${n === 1 ? "" : "s"} from featured?`,
    detail: "They will leave the homepage Featured carousel.",
  },
};

/**
 * Adds multi-select to a server-rendered table without making the table a
 * client component: rows carry `<input type="checkbox" data-bulk-id>`, the
 * header carries `data-bulk-all`, and this wrapper tracks them by event
 * delegation and shows an action bar while anything is selected.
 */
export function BulkSelectArea({
  children,
  canApprove,
  canFeature,
}: {
  children: ReactNode;
  canApprove: boolean;
  canFeature: boolean;
}) {
  const router = useRouter();
  const containerRef = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [pending, setPending] = useState<BulkAction | null>(null);
  const [isRunning, setIsRunning] = useState(false);

  const rowBoxes = useCallback(
    () =>
      Array.from(
        containerRef.current?.querySelectorAll<HTMLInputElement>(
          "input[data-bulk-id]",
        ) ?? [],
      ),
    [],
  );

  const sync = useCallback(() => {
    const boxes = rowBoxes();
    const ids = boxes
      .filter((box) => box.checked)
      .map((box) => box.dataset.bulkId as string);
    setSelected(ids);

    const all = containerRef.current?.querySelector<HTMLInputElement>(
      "input[data-bulk-all]",
    );
    if (all) {
      all.checked = boxes.length > 0 && ids.length === boxes.length;
      all.indeterminate = ids.length > 0 && ids.length < boxes.length;
    }
  }, [rowBoxes]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    function onChange(event: Event) {
      const target = event.target;
      if (!(target instanceof HTMLInputElement)) return;
      if (target.dataset.bulkAll !== undefined) {
        for (const box of rowBoxes()) box.checked = target.checked;
      }
      if (target.dataset.bulkAll !== undefined || target.dataset.bulkId) {
        sync();
      }
    }

    container.addEventListener("change", onChange);
    return () => container.removeEventListener("change", onChange);
  }, [rowBoxes, sync]);

  // New page of results (filters, pagination): start with nothing selected.
  const listKey = useSearchParams().toString();
  useEffect(() => {
    if (listKey === undefined) return;
    for (const box of rowBoxes()) box.checked = false;
    sync();
  }, [listKey, rowBoxes, sync]);

  function clear() {
    for (const box of rowBoxes()) box.checked = false;
    sync();
  }

  async function run(action: BulkAction) {
    setIsRunning(true);
    try {
      const response = await apiClient.admin.photographers.bulk.$post({
        json: { ids: selected, action },
      });
      if (!response.ok) {
        toast.error("That action failed. Nothing was changed.");
        return;
      }
      const { succeeded, failed } = await response.json();
      if (succeeded.length > 0) {
        toast.success(
          `${ACTION_COPY[action].label}d ${succeeded.length} photographer${succeeded.length === 1 ? "" : "s"}`,
        );
      }
      if (failed.length > 0) {
        const reasons = [...new Set(failed.map((entry) => entry.message))];
        toast.warning(
          `${failed.length} skipped: ${reasons.slice(0, 2).join("; ")}${reasons.length > 2 ? "…" : ""}`,
        );
      }
      clear();
      router.refresh();
    } catch {
      toast.error("We couldn't reach the server. Try again.");
    } finally {
      setIsRunning(false);
      setPending(null);
    }
  }

  const count = selected.length;

  return (
    <div ref={containerRef} className="relative">
      {children}

      {count > 0 ? (
        <div className="sticky bottom-4 z-20 mx-auto mt-3 flex w-fit max-w-full flex-wrap items-center gap-2 rounded-xl bg-slate-950 px-3 py-2 text-sm text-white shadow-lg">
          <span className="px-2 font-medium tabular-nums">
            {count} selected
          </span>
          {canApprove ? (
            <Button
              size="sm"
              variant="secondary"
              disabled={isRunning}
              onClick={() => setPending("approve")}
              className="gap-1.5"
            >
              <Check className="size-3.5" />
              Approve
            </Button>
          ) : null}
          {canFeature ? (
            <>
              <Button
                size="sm"
                variant="secondary"
                disabled={isRunning}
                onClick={() => setPending("feature")}
                className="gap-1.5"
              >
                <Star className="size-3.5" />
                Feature
              </Button>
              <Button
                size="sm"
                variant="secondary"
                disabled={isRunning}
                onClick={() => setPending("unfeature")}
                className="gap-1.5"
              >
                <StarOff className="size-3.5" />
                Unfeature
              </Button>
            </>
          ) : null}
          <button
            type="button"
            onClick={clear}
            aria-label="Clear selection"
            className="rounded-md p-1.5 text-white/70 hover:bg-white/10 hover:text-white"
          >
            <X className="size-4" />
          </button>
        </div>
      ) : null}

      <AlertDialog
        open={pending !== null}
        onOpenChange={(open) => !open && !isRunning && setPending(null)}
      >
        <AlertDialogContent>
          {pending ? (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>
                  {ACTION_COPY[pending].confirm(count)}
                </AlertDialogTitle>
                <AlertDialogDescription>
                  {ACTION_COPY[pending].detail}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel disabled={isRunning}>
                  Cancel
                </AlertDialogCancel>
                <AlertDialogAction
                  disabled={isRunning}
                  onClick={(event) => {
                    event.preventDefault();
                    void run(pending);
                  }}
                  className="gap-2"
                >
                  {isRunning ? (
                    <LoaderCircle className="size-4 animate-spin" />
                  ) : null}
                  {ACTION_COPY[pending].label}
                </AlertDialogAction>
              </AlertDialogFooter>
            </>
          ) : null}
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
