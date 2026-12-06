"use client";

import {
  Download,
  FileImage,
  Heart,
  Loader2,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useStudioAction } from "@/components/studio/studio-form";
import { Button } from "@/components/ui/button";
import { apiClient } from "@/lib/api-client";
import { cn } from "@/lib/utils";

export type StudioGridPhoto = {
  id: string;
  kind: "original" | "extra";
  setName: string;
  filename: string;
  isRaw: boolean;
  status: "uploading" | "processing" | "ready" | "failed";
  error: string | null;
  thumbUrl: string | null;
  loved: boolean;
  note: string | null;
  edit: {
    filename: string;
    status: "uploading" | "processing" | "ready" | "failed";
    thumbUrl: string | null;
  } | null;
};

type Mode = "all" | "selected" | "finals";

/**
 * The studio's view of a sheet: every photo, the client's picks, or the
 * edits. Select tiles to delete them.
 */
export function StudioPhotoGrid({
  sheetId,
  photos,
  mode,
}: {
  sheetId: string;
  photos: StudioGridPhoto[];
  mode: Mode;
}) {
  const router = useRouter();
  const { run, isPending } = useStudioAction();
  const [picked, setPicked] = useState<Set<string>>(new Set());

  const shown = useMemo(
    () =>
      photos.filter((p) =>
        mode === "all"
          ? p.kind === "original"
          : mode === "selected"
            ? p.kind === "original" && p.loved
            : p.edit !== null,
      ),
    [photos, mode],
  );
  const sets = useMemo(() => {
    const map = new Map<string, StudioGridPhoto[]>();
    for (const p of shown)
      map.set(p.setName, [...(map.get(p.setName) ?? []), p]);
    return [...map.entries()];
  }, [shown]);

  // Keep refreshing while the worker is still making previews.
  const pending = photos.some(
    (p) => p.status === "processing" || p.edit?.status === "processing",
  );
  useEffect(() => {
    if (!pending) return;
    const timer = setInterval(() => router.refresh(), 5000);
    return () => clearInterval(timer);
  }, [pending, router]);

  function toggle(id: string) {
    setPicked((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function removePicked() {
    const photoIds = [...picked];
    const route = apiClient.studio["contact-sheets"][":id"];
    const ok = await run(
      () =>
        mode === "finals"
          ? route.edits.delete.$post({
              param: { id: sheetId },
              json: { photoIds },
            })
          : route.photos.delete.$post({
              param: { id: sheetId },
              json: { photoIds },
            }),
      { success: mode === "finals" ? "Edits removed" : "Photos deleted" },
    );
    if (ok) setPicked(new Set());
  }

  if (!shown.length) {
    return (
      <p className="rounded-xl border border-dashed border-slate-300 px-4 py-10 text-center text-sm text-muted-foreground">
        {mode === "all"
          ? "No photos yet. Upload some above."
          : mode === "selected"
            ? "The client hasn't hearted any photos yet."
            : "No edits yet. Upload them above."}
      </p>
    );
  }

  return (
    <div className="space-y-5">
      {picked.size ? (
        <div className="sticky top-2 z-10 flex items-center gap-3 rounded-xl border border-slate-200 bg-white/95 px-4 py-2 text-sm shadow-sm backdrop-blur">
          <span className="flex-1 font-medium">{picked.size} selected</span>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setPicked(new Set())}
          >
            Clear
          </Button>
          <Button
            size="sm"
            variant="destructive"
            disabled={isPending}
            onClick={() => void removePicked()}
          >
            <Trash2 />
            {mode === "finals" ? "Remove edits" : "Delete"}
          </Button>
        </div>
      ) : null}
      {sets.map(([setName, list]) => (
        <section key={setName} className="space-y-2">
          <h3 className="text-sm font-semibold text-slate-700">
            {setName}{" "}
            <span className="font-normal text-muted-foreground">
              · {list.length}
            </span>
          </h3>
          <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8">
            {list.map((photo) => {
              const thumb =
                mode === "finals" ? photo.edit?.thumbUrl : photo.thumbUrl;
              const status =
                mode === "finals" ? photo.edit?.status : photo.status;
              const name =
                mode === "finals" ? photo.edit?.filename : photo.filename;
              const isPicked = picked.has(photo.id);
              return (
                <li key={photo.id} className="group relative">
                  <button
                    type="button"
                    onClick={() => toggle(photo.id)}
                    aria-pressed={isPicked}
                    aria-label={`Select ${name}`}
                    className={cn(
                      "relative block aspect-square w-full overflow-hidden rounded-lg bg-slate-100 ring-2 ring-transparent",
                      isPicked && "ring-primary",
                    )}
                  >
                    {thumb ? (
                      // biome-ignore lint/performance/noImgElement: signed GCS URLs, not optimisable
                      <img
                        src={thumb}
                        alt={name ?? ""}
                        loading="lazy"
                        className="size-full object-cover"
                      />
                    ) : (
                      <span className="flex size-full flex-col items-center justify-center gap-1 text-xs text-slate-500">
                        {status === "failed" ? (
                          <TriangleAlert className="size-5 text-amber-600" />
                        ) : status === "uploading" ? (
                          <FileImage className="size-5" />
                        ) : (
                          <Loader2 className="size-5 animate-spin" />
                        )}
                        {status === "failed"
                          ? "No preview"
                          : status === "uploading"
                            ? "Not uploaded"
                            : "Processing"}
                      </span>
                    )}
                    {photo.loved && mode !== "finals" ? (
                      <span className="absolute top-1 right-1 rounded-full bg-white/90 p-1">
                        <Heart className="size-3.5 fill-rose-500 text-rose-500" />
                      </span>
                    ) : null}
                    {photo.isRaw && mode !== "finals" ? (
                      <span className="absolute bottom-1 left-1 rounded bg-black/60 px-1 text-[10px] font-medium text-white">
                        RAW
                      </span>
                    ) : null}
                  </button>
                  <div className="mt-1 flex items-center gap-1">
                    <p
                      className="min-w-0 flex-1 truncate text-[11px] text-slate-600"
                      title={name}
                    >
                      {name}
                    </p>
                    {mode !== "finals" && photo.kind === "original" ? (
                      <a
                        href={`/api/studio/contact-sheets/${sheetId}/photos/${photo.id}/original`}
                        aria-label={`Download original ${photo.filename}`}
                        className="rounded p-0.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                      >
                        <Download className="size-3.5" />
                      </a>
                    ) : null}
                  </div>
                  {photo.note && mode === "selected" ? (
                    <p className="text-[11px] text-rose-700">“{photo.note}”</p>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
