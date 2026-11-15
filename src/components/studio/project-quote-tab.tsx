"use client";

import {
  ChevronRight,
  ExternalLink,
  FileText,
  ImageIcon,
  Link2,
  Loader2,
  Trash2,
  Upload,
} from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiClient } from "@/lib/api-client";
import { readApiResponse } from "@/lib/api-response";
import { formatDay } from "@/lib/studio";
import { cn } from "@/lib/utils";
import type { StudioProjectDocument } from "@/server/db/schema";
import { ConfirmAction } from "./confirm-action";
import { StudioCard } from "./studio-ui";

const MAX_BYTES = 2 * 1024 * 1024;
const ACCEPT = "application/pdf,image/jpeg,image/png";

export function ProjectQuoteTab({
  projectId,
  document,
  visible: savedVisible,
  nextHref,
}: {
  projectId: string;
  document: StudioProjectDocument | null;
  visible: boolean;
  nextHref: string;
}) {
  const router = useRouter();
  const urlId = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const [visible, setVisible] = useState(savedVisible);
  const [savingVisible, setSavingVisible] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [url, setUrl] = useState(document?.kind === "link" ? document.url : "");
  const [savingUrl, setSavingUrl] = useState(false);

  useEffect(() => setVisible(savedVisible), [savedVisible]);
  useEffect(
    () => setUrl(document?.kind === "link" ? document.url : ""),
    [document],
  );

  const patchQuote = (json: { visible?: boolean; url?: string | null }) =>
    apiClient.studio.projects[":id"].quote.$patch({
      param: { id: projectId },
      json,
    });

  async function toggleVisible() {
    const next = !visible;
    setVisible(next);
    setSavingVisible(true);
    try {
      const response = await patchQuote({ visible: next });
      if (!response.ok) {
        const { errorMessage } = await readApiResponse(response);
        setVisible(!next);
        toast.error(errorMessage ?? "Couldn't update the portal setting.");
        return;
      }
      toast.success(
        next ? "Quote is visible on the portal" : "Quote hidden from portal",
      );
      router.refresh();
    } catch {
      setVisible(!next);
      toast.error("Network error. Please try again.");
    } finally {
      setSavingVisible(false);
    }
  }

  async function upload(file: File) {
    if (!ACCEPT.split(",").includes(file.type)) {
      toast.error("Please choose a PDF, JPG or PNG file.");
      return;
    }
    if (file.size > MAX_BYTES) {
      toast.error("Please choose a file under 2 MB.");
      return;
    }
    setUploading(true);
    try {
      const body = new FormData();
      body.set("file", file);
      body.set("projectId", projectId);
      body.set("purpose", "quote");
      const response = await fetch("/api/uploads/studio-document", {
        method: "POST",
        body,
        credentials: "include",
      });
      const { errorMessage } = await readApiResponse(response);
      if (!response.ok) {
        toast.error(errorMessage ?? "Upload failed.");
        return;
      }
      toast.success("Quote uploaded");
      router.refresh();
    } catch {
      toast.error("Upload failed. Check your connection.");
    } finally {
      setUploading(false);
    }
  }

  async function saveUrl() {
    const value = url.trim();
    if (!value || value === document?.url) return;
    setSavingUrl(true);
    try {
      const response = await patchQuote({ url: value });
      const { errorMessage } = await readApiResponse(response);
      if (!response.ok) {
        toast.error(errorMessage ?? "Couldn't save that link.");
        return;
      }
      toast.success("Quote link saved");
      router.refresh();
    } catch {
      toast.error("Network error. Please try again.");
    } finally {
      setSavingUrl(false);
    }
  }

  const urlDirty = url.trim() !== "" && url.trim() !== document?.url;

  return (
    <StudioCard className="p-5 sm:p-6">
      <h2 className="font-semibold text-slate-950">
        Quote document <span className="text-destructive">*</span>
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Upload the quote sent to the client. PDF, JPG or PNG accepted, max 2 MB.
      </p>

      <div className="mt-5 flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3">
        <button
          type="button"
          role="switch"
          aria-checked={visible}
          aria-label="Show quote on the client portal"
          onClick={toggleVisible}
          disabled={savingVisible}
          className={cn(
            "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none disabled:opacity-60",
            visible ? "bg-primary" : "bg-slate-300",
          )}
        >
          <span
            className={cn(
              "inline-block size-5 rounded-full bg-white shadow transition-transform",
              visible ? "translate-x-5.5" : "translate-x-0.5",
            )}
          />
        </button>
        <div className="min-w-0">
          <p className="text-sm font-medium text-slate-900">Show quote</p>
          <p className="text-xs text-muted-foreground">
            {visible
              ? "The quote document is visible to the client in their portal."
              : "Hidden. The client won't see the quote in their portal."}
          </p>
        </div>
      </div>

      <input
        ref={fileRef}
        type="file"
        accept={ACCEPT}
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void upload(file);
          e.target.value = "";
        }}
      />

      {document && (
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 p-3">
          {document.kind === "image" ? (
            // biome-ignore lint/performance/noImgElement: uploaded remote file
            <img
              src={document.url}
              alt=""
              className="size-14 shrink-0 rounded-lg border border-slate-200 object-cover"
            />
          ) : (
            <span className="flex size-14 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              {document.kind === "pdf" ? (
                <FileText className="size-6" />
              ) : (
                <Link2 className="size-6" />
              )}
            </span>
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-slate-900">
              {document.fileName ??
                (document.kind === "link" ? document.url : "Quote")}
            </p>
            <p className="text-xs text-muted-foreground">
              {document.kind === "pdf"
                ? "PDF"
                : document.kind === "image"
                  ? "Image"
                  : "Link"}{" "}
              · added {formatDay(document.updatedAt)}
            </p>
          </div>
          <div className="flex items-center gap-1">
            <Button asChild variant="outline" size="sm">
              <a href={document.url} target="_blank" rel="noopener noreferrer">
                <ExternalLink />
                Open
              </a>
            </Button>
            <ConfirmAction
              trigger={
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Remove quote"
                  className="text-red-500 hover:bg-red-50 hover:text-red-600"
                >
                  <Trash2 />
                </Button>
              }
              title="Remove the quote?"
              description="The client will no longer see it in their portal."
              confirmLabel="Remove"
              success="Quote removed"
              request={() => patchQuote({ url: null })}
            />
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={() => fileRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          const file = e.dataTransfer.files?.[0];
          if (file) void upload(file);
        }}
        disabled={uploading}
        className={cn(
          "mt-4 flex w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-7 text-sm transition-colors",
          dragging
            ? "border-primary bg-primary/5 text-primary"
            : "border-slate-300 text-muted-foreground hover:border-primary hover:text-primary",
        )}
      >
        {uploading ? (
          <Loader2 className="size-4 animate-spin" />
        ) : document ? (
          <ImageIcon className="size-4" />
        ) : (
          <Upload className="size-4" />
        )}
        {uploading
          ? "Uploading…"
          : document
            ? "Click to replace quote (PDF / JPG / PNG)"
            : "Click to upload quote (PDF / JPG / PNG)"}
      </button>

      <div className="mt-4">
        <label
          htmlFor={urlId}
          className="text-[11px] font-semibold uppercase tracking-wider text-slate-500"
        >
          Or enter URL directly
        </label>
        <div className="mt-1.5 flex gap-2">
          <Input
            id={urlId}
            type="url"
            inputMode="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void saveUrl();
              }
            }}
            placeholder="https://…"
            maxLength={1000}
            className="h-10"
          />
          {urlDirty && (
            <Button className="h-10" onClick={saveUrl} disabled={savingUrl}>
              {savingUrl && <Loader2 className="animate-spin" />}
              Save link
            </Button>
          )}
        </div>
        <p className="mt-1.5 text-xs text-muted-foreground">
          A Google Drive or Dropbox link works too. It replaces any uploaded
          file.
        </p>
      </div>

      <div className="mt-6 flex justify-end">
        <Button asChild>
          <Link href={nextHref as Route}>
            Next
            <ChevronRight />
          </Link>
        </Button>
      </div>
    </StudioCard>
  );
}
