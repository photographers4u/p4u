"use client";

import { CheckCircle2, FolderUp, Loader2, Upload, XCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiClient } from "@/lib/api-client";
import { readApiResponse } from "@/lib/api-response";
import {
  formatBytes,
  isImageFile,
  isRawFile,
  SHEET_UPLOAD_BATCH,
} from "@/lib/contact-sheet";
import { cn } from "@/lib/utils";
import { resumableUpload, runPool } from "./resumable-upload";

type Ticket = { name: string; photoId: string; uploadUrl: string };
type Rejection = { name: string; reason: string };

type Progress = {
  total: number;
  done: number;
  failed: number;
  bytesTotal: number;
  bytesSent: number;
  rejected: Rejection[];
  running: boolean;
};

const EMPTY: Progress = {
  total: 0,
  done: 0,
  failed: 0,
  bytesTotal: 0,
  bytesSent: 0,
  rejected: [],
  running: false,
};

/** Reads every file in dropped folders (Chrome, Safari, Firefox). */
async function filesFromDrop(items: DataTransferItemList): Promise<File[]> {
  const entries = [...items]
    .map((item) => item.webkitGetAsEntry?.())
    .filter((e): e is FileSystemEntry => Boolean(e));
  if (!entries.length) return [];
  const files: File[] = [];
  async function walk(entry: FileSystemEntry): Promise<void> {
    if (entry.isFile) {
      files.push(
        await new Promise<File>((resolve, reject) =>
          (entry as FileSystemFileEntry).file(resolve, reject),
        ),
      );
      return;
    }
    const reader = (entry as FileSystemDirectoryEntry).createReader();
    // readEntries returns at most ~100 entries per call.
    for (;;) {
      const batch = await new Promise<FileSystemEntry[]>((resolve, reject) =>
        reader.readEntries(resolve, reject),
      );
      if (!batch.length) break;
      for (const child of batch) await walk(child);
    }
  }
  for (const entry of entries) await walk(entry);
  return files;
}

/**
 * Drag photos or whole folders in. Each file goes straight to the bucket
 * (4 at a time, resumable); the server only hands out upload links.
 */
export function SheetUploader({
  sheetId,
  kind,
  sets = [],
  disabled,
  disabledReason,
}: {
  sheetId: string;
  kind: "original" | "edit";
  sets?: string[];
  disabled?: boolean;
  disabledReason?: string;
}) {
  const router = useRouter();
  const inputId = useId();
  const folderRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [setName, setSetName] = useState(sets[sets.length - 1] ?? "");
  const [dragging, setDragging] = useState(false);
  const [progress, setProgress] = useState<Progress>(EMPTY);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => {
    folderRef.current?.setAttribute("webkitdirectory", "");
  }, []);

  useEffect(() => {
    if (!progress.running) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [progress.running]);

  async function start(picked: File[]) {
    const files = picked.filter(
      (f) =>
        !f.name.startsWith(".") && (isImageFile(f.name) || isRawFile(f.name)),
    );
    const skipped = picked.length - files.length;
    if (!files.length) {
      toast.error("No photo files found.");
      return;
    }
    const controller = new AbortController();
    abort.current = controller;
    const sent = new Map<string, number>();
    setProgress({
      ...EMPTY,
      total: files.length,
      bytesTotal: files.reduce((sum, f) => sum + f.size, 0),
      running: true,
      rejected: skipped
        ? [
            {
              name: `${skipped} file${skipped === 1 ? "" : "s"}`,
              reason: "Not photos",
            },
          ]
        : [],
    });
    const bump = (
      patch: Partial<Progress> | ((p: Progress) => Partial<Progress>),
    ) =>
      setProgress((p) => ({
        ...p,
        ...(typeof patch === "function" ? patch(p) : patch),
      }));

    try {
      for (let i = 0; i < files.length; i += SHEET_UPLOAD_BATCH) {
        if (controller.signal.aborted) break;
        const batch = files.slice(i, i + SHEET_UPLOAD_BATCH);
        const response = await apiClient.studio["contact-sheets"][
          ":id"
        ].uploads.$post({
          param: { id: sheetId },
          json: {
            kind,
            setName: kind === "original" ? setName.trim() || null : null,
            files: batch.map((f) => ({
              name: f.name,
              size: f.size,
              type: f.type,
            })),
          },
        });
        const { payload, errorMessage } = await readApiResponse<{
          tickets: Ticket[];
          rejected: Rejection[];
        }>(response);
        if (!response.ok || !payload) {
          toast.error(errorMessage ?? "Couldn't start the upload.");
          bump((p) => ({ failed: p.failed + batch.length }));
          break;
        }
        const failedNow = payload.rejected.length;
        bump((p) => ({
          rejected: [...p.rejected, ...payload.rejected],
          failed: p.failed + failedNow,
        }));

        const byName = new Map<string, File[]>();
        for (const f of batch)
          byName.set(f.name, [...(byName.get(f.name) ?? []), f]);
        const finished: string[] = [];

        await runPool(payload.tickets, 4, async (ticket) => {
          const file = byName.get(ticket.name)?.shift();
          if (!file) return;
          const key = ticket.photoId;
          try {
            await resumableUpload(
              ticket.uploadUrl,
              file,
              (bytes) => {
                const before = sent.get(key) ?? 0;
                sent.set(key, bytes);
                bump((p) => ({ bytesSent: p.bytesSent + bytes - before }));
              },
              controller.signal,
            );
            finished.push(ticket.photoId);
            bump((p) => ({ done: p.done + 1 }));
          } catch {
            bump((p) => ({ failed: p.failed + 1 }));
          }
        });

        if (finished.length) {
          await apiClient.studio["contact-sheets"][
            ":id"
          ].uploads.complete.$post({
            param: { id: sheetId },
            json: { kind, photoIds: finished },
          });
        }
        router.refresh();
      }
    } catch {
      toast.error("Upload stopped. Check your connection and try again.");
    } finally {
      bump({ running: false });
      router.refresh();
    }
  }

  const pct = progress.bytesTotal
    ? Math.min(
        100,
        Math.round((progress.bytesSent / progress.bytesTotal) * 100),
      )
    : 0;
  const blocked = disabled || progress.running;

  return (
    <div className="space-y-3">
      {kind === "original" ? (
        <div className="flex flex-wrap items-end gap-2">
          <label
            htmlFor={inputId}
            className="text-xs font-medium text-slate-700"
          >
            Set (event)
            <Input
              id={inputId}
              list={`${inputId}-sets`}
              placeholder="e.g. Haldi, Wedding, Reception"
              value={setName}
              maxLength={60}
              onChange={(e) => setSetName(e.target.value)}
              className="mt-1 w-64"
            />
          </label>
          <datalist id={`${inputId}-sets`}>
            {sets.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
        </div>
      ) : null}

      <section
        aria-label={kind === "original" ? "Upload photos" : "Upload edits"}
        onDragOver={(e) => {
          e.preventDefault();
          if (!blocked) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={async (e) => {
          e.preventDefault();
          setDragging(false);
          if (blocked) return;
          const fromFolders = await filesFromDrop(e.dataTransfer.items);
          void start(
            fromFolders.length ? fromFolders : [...e.dataTransfer.files],
          );
        }}
        className={cn(
          "flex flex-col items-center gap-3 rounded-xl border-2 border-dashed px-4 py-8 text-center transition",
          dragging
            ? "border-primary bg-primary/5"
            : "border-slate-300 bg-slate-50/60",
          disabled && "opacity-60",
        )}
      >
        <Upload className="size-6 text-slate-500" />
        <div>
          <p className="text-sm font-medium text-slate-900">
            {kind === "original"
              ? "Drop photos or folders here (RAW or JPEG)"
              : "Drop the edited photos here"}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {disabled && disabledReason
              ? disabledReason
              : kind === "original"
                ? "Files upload straight to secure storage. Keep this tab open."
                : "Edits match their originals by filename (IMG_1234.CR3 → IMG_1234.jpg). Others go to Extras."}
          </p>
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          <Button
            type="button"
            size="sm"
            disabled={blocked}
            onClick={() => fileRef.current?.click()}
          >
            <Upload />
            Choose files
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={blocked}
            onClick={() => folderRef.current?.click()}
          >
            <FolderUp />
            Choose folder
          </Button>
        </div>
        <input
          ref={fileRef}
          type="file"
          multiple
          hidden
          accept={
            kind === "original"
              ? "image/*,.cr2,.cr3,.nef,.nrw,.arw,.srf,.sr2,.raf,.dng,.orf,.rw2,.pef,.srw,.3fr,.iiq"
              : "image/*"
          }
          onChange={(e) => {
            const files = [...(e.target.files ?? [])];
            e.target.value = "";
            if (files.length) void start(files);
          }}
        />
        <input
          ref={folderRef}
          type="file"
          multiple
          hidden
          onChange={(e) => {
            const files = [...(e.target.files ?? [])];
            e.target.value = "";
            if (files.length) void start(files);
          }}
        />
      </section>

      {progress.total > 0 ? (
        <div
          className="rounded-xl border border-slate-200 bg-white p-4 text-sm"
          aria-live="polite"
        >
          <div className="flex items-center gap-2">
            {progress.running ? (
              <Loader2 className="size-4 animate-spin text-primary" />
            ) : progress.failed ? (
              <XCircle className="size-4 text-amber-600" />
            ) : (
              <CheckCircle2 className="size-4 text-emerald-600" />
            )}
            <p className="flex-1 font-medium">
              {progress.running
                ? `Uploading ${progress.done} of ${progress.total}…`
                : `${progress.done} uploaded${progress.failed ? `, ${progress.failed} not uploaded` : ""}`}
            </p>
            <span className="text-xs text-muted-foreground">
              {formatBytes(progress.bytesSent)} /{" "}
              {formatBytes(progress.bytesTotal)}
            </span>
            {progress.running ? (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => abort.current?.abort()}
              >
                Stop
              </Button>
            ) : null}
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full bg-primary transition-[width]"
              style={{ width: `${pct}%` }}
            />
          </div>
          {!progress.running && progress.done > 0 && kind === "original" ? (
            <p className="mt-2 text-xs text-muted-foreground">
              Previews appear in a few seconds as each photo is processed.
            </p>
          ) : null}
          {progress.rejected.length ? (
            <ul className="mt-2 max-h-32 space-y-0.5 overflow-y-auto text-xs text-amber-700">
              {progress.rejected.slice(0, 50).map((r, i) => (
                <li key={`${r.name}-${i}`}>
                  {r.name}: {r.reason}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
