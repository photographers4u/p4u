"use client";

import {
  ArrowUpRight,
  Check,
  Images,
  Keyboard,
  PauseCircle,
  X,
} from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { apiClient } from "@/lib/api-client";
import { readApiResponse } from "@/lib/api-response";
import { getProfileInitials } from "@/lib/photographer-presentation";
import type { PhotographerReviewDecisionStatus } from "@/lib/photographer-status";
import { photographerReviewPhotoMinimum } from "@/lib/photographer-upload-config";
import {
  HOLD_REASON_PRESETS,
  REJECT_REASON_PRESETS,
  type ReviewReasonPreset,
} from "@/lib/review-reasons";
import { cn } from "@/lib/utils";
import type {
  ReviewQueueItem,
  ReviewQueueStatus,
} from "@/server/db/dal/review-queue";
import type { ReviewPhotographerInput } from "@/zod/schema/photographer";

const DAY = 24 * 60 * 60 * 1000;

export const REVIEW_STATUS_TABS: {
  status: ReviewQueueStatus;
  label: string;
}[] = [
  { status: "submitted", label: "Submitted" },
  { status: "pending_verification", label: "Pending verification" },
  { status: "on_hold", label: "On hold" },
];

type ReasonStatus = "rejected" | "on_hold";

export type ReviewWorkspaceSelection = {
  id: string;
  name: string | null;
  allowedTransitions: PhotographerReviewDecisionStatus[];
};

function queueHref(status: ReviewQueueStatus, id?: string) {
  const params = new URLSearchParams({ status });
  if (id) params.set("id", id);
  return `/admin/review?${params.toString()}` as Route;
}

function isTyping(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)
  );
}

/**
 * Review inbox: the queue on the left, the selected profile on the right,
 * and keyboard shortcuts so a reviewer can work through it without the
 * mouse. After a decision it moves to the next profile on its own.
 */
export function ReviewWorkspace({
  status,
  counts,
  items,
  selected,
  now,
  children,
}: {
  status: ReviewQueueStatus;
  counts: Record<ReviewQueueStatus, number>;
  items: ReviewQueueItem[];
  selected: ReviewWorkspaceSelection | null;
  now: number;
  children: ReactNode;
}) {
  const router = useRouter();
  const [approveOpen, setApproveOpen] = useState(false);
  const [reasonStatus, setReasonStatus] = useState<ReasonStatus | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const listRef = useRef<HTMLOListElement>(null);

  const selectedIndex = useMemo(
    () => items.findIndex((item) => item.id === selected?.id),
    [items, selected?.id],
  );
  const allowed = selected?.allowedTransitions ?? [];
  const displayName = selected?.name?.trim() || "this photographer";

  const select = useCallback(
    (id: string | undefined) => {
      if (!id) return;
      router.replace(queueHref(status, id), { scroll: false });
    },
    [router, status],
  );

  const move = useCallback(
    (offset: number) => {
      if (items.length === 0) return;
      const from = selectedIndex === -1 ? (offset > 0 ? -1 : 0) : selectedIndex;
      const next = Math.min(items.length - 1, Math.max(0, from + offset));
      select(items[next]?.id);
    },
    [items, selectedIndex, select],
  );

  // Keep the selected row in view as the reviewer moves with the keyboard.
  useEffect(() => {
    if (!selected?.id) return;
    listRef.current
      ?.querySelector<HTMLElement>(`[data-id="${selected.id}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [selected?.id]);

  const anyDialogOpen = approveOpen || reasonStatus !== null || helpOpen;

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (anyDialogOpen || isSubmitting) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (isTyping(event.target)) return;

      switch (event.key) {
        case "j":
        case "ArrowDown":
          event.preventDefault();
          move(1);
          break;
        case "k":
        case "ArrowUp":
          event.preventDefault();
          move(-1);
          break;
        case "a":
          if (allowed.includes("approved")) {
            event.preventDefault();
            setApproveOpen(true);
          }
          break;
        case "h":
          if (allowed.includes("on_hold")) {
            event.preventDefault();
            setReasonStatus("on_hold");
          }
          break;
        case "r":
          if (allowed.includes("rejected")) {
            event.preventDefault();
            setReasonStatus("rejected");
          }
          break;
        case "o":
          if (selected) {
            event.preventDefault();
            router.push(`/admin/photographer/${selected.id}` as Route);
          }
          break;
        case "?":
          event.preventDefault();
          setHelpOpen(true);
          break;
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [allowed, anyDialogOpen, isSubmitting, move, router, selected]);

  async function submit(data: ReviewPhotographerInput) {
    if (!selected) return false;
    setIsSubmitting(true);

    try {
      const response = await apiClient.photographer[":id"].review.$patch({
        param: { id: selected.id },
        json: data,
      });
      const { errorMessage } = await readApiResponse(response);

      if (!response.ok) {
        toast.error(errorMessage ?? "We couldn't save that decision.");
        return false;
      }

      toast.success(
        data.status === "approved"
          ? `Approved ${displayName}`
          : data.status === "on_hold"
            ? `Put ${displayName} on hold`
            : `Rejected ${displayName}`,
      );

      // Continue with the profile below; at the end of the list, the one above.
      const next = items[selectedIndex + 1]?.id ?? items[selectedIndex - 1]?.id;
      router.replace(queueHref(status, next), { scroll: false });
      router.refresh();
      return true;
    } catch {
      toast.error("We couldn't reach the server. Try again.");
      return false;
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="space-y-4">
      <nav
        aria-label="Queue"
        className="flex flex-wrap items-center gap-2 border-b border-slate-200"
      >
        {REVIEW_STATUS_TABS.map((tab) => {
          const isActive = tab.status === status;
          return (
            <Link
              key={tab.status}
              href={queueHref(tab.status)}
              className={cn(
                "-mb-px flex items-center gap-2 border-b-2 px-3 py-2.5 text-sm font-medium transition-colors",
                isActive
                  ? "border-slate-950 text-slate-950"
                  : "border-transparent text-slate-500 hover:text-slate-950",
              )}
            >
              {tab.label}
              <span
                className={cn(
                  "rounded-full px-2 py-0.5 text-xs tabular-nums",
                  isActive
                    ? "bg-slate-950 text-white"
                    : "bg-slate-100 text-slate-600",
                )}
              >
                {counts[tab.status].toLocaleString("en-IN")}
              </span>
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => setHelpOpen(true)}
          className="ml-auto flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-950"
        >
          <Keyboard className="size-3.5" />
          Shortcuts
          <Kbd>?</Kbd>
        </button>
      </nav>

      <div className="grid gap-4 lg:h-[calc(100svh-13rem)] lg:min-h-[520px] lg:grid-cols-[minmax(300px,380px)_minmax(0,1fr)]">
        <section
          aria-label="Profiles waiting"
          className="flex min-h-0 flex-col overflow-hidden rounded-lg border border-slate-200 bg-white"
        >
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2.5 text-xs text-slate-500">
            <span>Longest waiting first</span>
            <span className="tabular-nums">
              {items.length === counts[status]
                ? `${items.length} profiles`
                : `First ${items.length} of ${counts[status]}`}
            </span>
          </div>
          {items.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center">
              <span className="flex size-10 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
                <Check className="size-5" />
              </span>
              <p className="font-medium text-slate-950">Queue is clear</p>
              <p className="text-sm text-slate-500">
                Nothing is waiting in this list.
              </p>
            </div>
          ) : (
            <ol ref={listRef} className="min-h-0 flex-1 overflow-y-auto">
              {items.map((item) => (
                <QueueRow
                  key={item.id}
                  item={item}
                  isSelected={item.id === selected?.id}
                  now={now}
                  onSelect={() => select(item.id)}
                />
              ))}
            </ol>
          )}
        </section>

        <section
          aria-label="Selected profile"
          className="flex min-h-0 flex-col overflow-hidden rounded-lg border border-slate-200 bg-white"
        >
          {selected ? (
            <>
              <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
              <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 bg-slate-50/80 px-4 py-3">
                {allowed.includes("approved") ? (
                  <Button
                    disabled={isSubmitting}
                    onClick={() => setApproveOpen(true)}
                    className="gap-2"
                  >
                    <Check className="size-4" />
                    Approve
                    <Kbd tone="inverse">A</Kbd>
                  </Button>
                ) : null}
                {allowed.includes("on_hold") ? (
                  <Button
                    variant="outline"
                    disabled={isSubmitting}
                    onClick={() => setReasonStatus("on_hold")}
                    className="gap-2"
                  >
                    <PauseCircle className="size-4" />
                    Hold
                    <Kbd>H</Kbd>
                  </Button>
                ) : null}
                {allowed.includes("rejected") ? (
                  <Button
                    variant="outline"
                    disabled={isSubmitting}
                    onClick={() => setReasonStatus("rejected")}
                    className="gap-2 text-rose-700 hover:text-rose-800"
                  >
                    <X className="size-4" />
                    Reject
                    <Kbd>R</Kbd>
                  </Button>
                ) : null}
                <Link
                  href={`/admin/photographer/${selected.id}` as Route}
                  className="ml-auto inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-950"
                >
                  Full profile
                  <ArrowUpRight className="size-4" />
                  <Kbd>O</Kbd>
                </Link>
              </div>
            </>
          ) : (
            <div className="flex flex-1 items-center justify-center p-8 text-sm text-slate-500">
              {items.length > 0
                ? "Select a profile, or press J to start."
                : "Nothing to review here."}
            </div>
          )}
        </section>
      </div>

      <AlertDialog open={approveOpen} onOpenChange={setApproveOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Approve {displayName}?</AlertDialogTitle>
            <AlertDialogDescription>
              Their profile goes live with a verified badge, and they get an
              email and an in-app message.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isSubmitting}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              autoFocus
              disabled={isSubmitting}
              onClick={async (event) => {
                event.preventDefault();
                if (
                  await submit({ status: "approved", rejectionReason: null })
                ) {
                  setApproveOpen(false);
                }
              }}
            >
              {isSubmitting ? "Approving..." : "Approve"}
              <Kbd tone="inverse">↵</Kbd>
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <ReasonDialog
        status={reasonStatus}
        displayName={displayName}
        isSubmitting={isSubmitting}
        onClose={() => setReasonStatus(null)}
        onSubmit={async (reason) => {
          if (!reasonStatus) return;
          if (await submit({ status: reasonStatus, rejectionReason: reason })) {
            setReasonStatus(null);
          }
        }}
      />

      <Dialog open={helpOpen} onOpenChange={setHelpOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogTitle>Keyboard shortcuts</DialogTitle>
          <dl className="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-2.5 text-sm">
            {[
              [["J", "↓"], "Next profile"],
              [["K", "↑"], "Previous profile"],
              [["A"], "Approve"],
              [["H"], "Put on hold"],
              [["R"], "Reject"],
              [["O"], "Open full profile"],
              [["⌘", "↵"], "Send a hold or reject reason"],
              [["?"], "Show this list"],
            ].map(([keys, label]) => (
              <div key={label as string} className="contents">
                <dt className="flex gap-1">
                  {(keys as string[]).map((key) => (
                    <Kbd key={key}>{key}</Kbd>
                  ))}
                </dt>
                <dd className="text-slate-600">{label as string}</dd>
              </div>
            ))}
          </dl>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function QueueRow({
  item,
  isSelected,
  now,
  onSelect,
}: {
  item: ReviewQueueItem;
  isSelected: boolean;
  now: number;
  onSelect: () => void;
}) {
  const waitingDays = Math.floor(
    (now - new Date(item.updatedAt).getTime()) / DAY,
  );
  const isReady =
    Boolean(item.avatar) &&
    item.uploadsCount >= photographerReviewPhotoMinimum &&
    item.specialitiesCount > 0;

  return (
    <li data-id={item.id}>
      <button
        type="button"
        onClick={onSelect}
        aria-current={isSelected ? "true" : undefined}
        className={cn(
          "flex w-full items-center gap-3 border-l-2 px-4 py-3 text-left transition-colors",
          isSelected
            ? "border-slate-950 bg-slate-100"
            : "border-transparent hover:bg-slate-50",
        )}
      >
        <span className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-slate-100 text-xs font-semibold text-slate-600">
          {item.avatar ? (
            // biome-ignore lint/performance/noImgElement: uploaded assets are stored on an external host
            <img src={item.avatar} alt="" className="size-full object-cover" />
          ) : (
            getProfileInitials(item.name)
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium text-slate-950">
            {item.name ?? "Untitled profile"}
          </span>
          <span className="flex items-center gap-2 text-xs text-slate-500">
            <span className="truncate">{item.locationCity ?? "No city"}</span>
            <span aria-hidden>·</span>
            <span className="inline-flex items-center gap-1">
              <Images className="size-3" />
              {item.uploadsCount}
            </span>
            {isReady ? null : (
              <span className="text-amber-700">Incomplete</span>
            )}
          </span>
        </span>
        <WaitingBadge days={waitingDays} />
      </button>
    </li>
  );
}

function WaitingBadge({ days }: { days: number }) {
  return (
    <span
      title={`Waiting ${days} day${days === 1 ? "" : "s"} since the last change`}
      className={cn(
        "shrink-0 rounded-full px-2 py-0.5 text-xs font-medium tabular-nums",
        days <= 2
          ? "bg-emerald-50 text-emerald-700"
          : days <= 7
            ? "bg-amber-50 text-amber-700"
            : "bg-rose-50 text-rose-700",
      )}
    >
      {days < 1 ? "Today" : `${days}d`}
    </span>
  );
}

function ReasonDialog({
  status,
  displayName,
  isSubmitting,
  onClose,
  onSubmit,
}: {
  status: ReasonStatus | null;
  displayName: string;
  isSubmitting: boolean;
  onClose: () => void;
  onSubmit: (reason: string) => void | Promise<void>;
}) {
  const [reason, setReason] = useState("");
  const isHold = status === "on_hold";
  const presets: readonly ReviewReasonPreset[] = isHold
    ? HOLD_REASON_PRESETS
    : REJECT_REASON_PRESETS;

  // Start blank each time the dialog opens.
  useEffect(() => {
    if (status) setReason("");
  }, [status]);

  function togglePreset(text: string) {
    setReason((current) =>
      current.includes(text)
        ? current
            .replace(text, "")
            .replace(/\n{2,}/g, "\n")
            .trim()
        : [current.trim(), text].filter(Boolean).join("\n"),
    );
  }

  const canSubmit = reason.trim().length > 0 && !isSubmitting;

  return (
    <Dialog open={status !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <div className="space-y-1.5">
          <DialogTitle>
            {isHold ? `Put ${displayName} on hold` : `Reject ${displayName}`}
          </DialogTitle>
          <DialogDescription>
            {displayName} will see this reason. Pick one or more, then edit if
            needed.
          </DialogDescription>
        </div>

        <div className="flex flex-wrap gap-2">
          {presets.map((preset) => {
            const isOn = reason.includes(preset.text);
            return (
              <button
                key={preset.key}
                type="button"
                aria-pressed={isOn}
                onClick={() => togglePreset(preset.text)}
                className={cn(
                  "rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
                  isOn
                    ? "border-slate-950 bg-slate-950 text-white"
                    : "border-slate-200 text-slate-700 hover:border-slate-400",
                )}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        <textarea
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          onKeyDown={(event) => {
            if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
              event.preventDefault();
              if (canSubmit) void onSubmit(reason.trim());
            }
          }}
          placeholder={
            isHold
              ? "What should they fix before you approve?"
              : "Why can't this profile be listed?"
          }
          rows={5}
          disabled={isSubmitting}
          className="w-full rounded-lg border border-input bg-background px-3 py-2.5 text-sm outline-none transition focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30"
        />

        <div className="flex items-center justify-end gap-2">
          <Button variant="outline" disabled={isSubmitting} onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant={isHold ? "default" : "destructive"}
            disabled={!canSubmit}
            onClick={() => void onSubmit(reason.trim())}
            className="gap-2"
          >
            {isSubmitting ? "Saving..." : isHold ? "Put on hold" : "Reject"}
            <Kbd tone="inverse">⌘↵</Kbd>
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Kbd({
  children,
  tone = "default",
}: {
  children: ReactNode;
  tone?: "default" | "inverse";
}) {
  return (
    <kbd
      className={cn(
        "inline-flex h-5 min-w-5 items-center justify-center rounded border px-1 font-sans text-[11px] font-medium",
        tone === "inverse"
          ? "border-white/25 bg-white/10 text-current"
          : "border-slate-200 bg-white text-slate-500",
      )}
    >
      {children}
    </kbd>
  );
}
