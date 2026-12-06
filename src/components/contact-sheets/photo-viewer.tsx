"use client";

import {
  ChevronLeft,
  ChevronRight,
  Download,
  Heart,
  Loader2,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

export type ViewerItem = {
  id: string;
  filename: string;
  src: string;
  /** Shown instantly while the large image loads. */
  thumbUrl: string | null;
  downloadUrl?: string;
};

/**
 * Full-screen photo viewer: swipe or arrow keys to move, heart in the
 * corner. Previews can't be right-click saved or dragged out.
 */
export function PhotoViewer({
  items,
  index,
  onIndex,
  onClose,
  loved,
  onToggleLove,
  readOnly,
}: {
  items: ViewerItem[];
  index: number;
  onIndex: (index: number) => void;
  onClose: () => void;
  loved?: (id: string) => boolean;
  onToggleLove?: (id: string) => void;
  readOnly?: boolean;
}) {
  const item = items[index];
  const touch = useRef<{ x: number; y: number } | null>(null);
  const [loaded, setLoaded] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
      else if (event.key === "ArrowRight" && index < items.length - 1)
        onIndex(index + 1);
      else if (event.key === "ArrowLeft" && index > 0) onIndex(index - 1);
      else if (
        (event.key === "h" || event.key === " ") &&
        onToggleLove &&
        item
      ) {
        event.preventDefault();
        onToggleLove(item.id);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index, items.length, item, onClose, onIndex, onToggleLove]);

  // Warm the next image so swiping feels instant.
  useEffect(() => {
    const next = items[index + 1];
    if (next) {
      const img = new Image();
      img.src = next.src;
    }
  }, [index, items]);

  if (!item) return null;
  const isLoved = loved?.(item.id) ?? false;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={item.filename}
      className="fixed inset-0 z-50 flex flex-col bg-black text-white"
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className="flex items-center gap-2 px-3 py-2">
        <button
          ref={closeRef}
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="rounded-full p-2 hover:bg-white/10"
        >
          <X className="size-5" />
        </button>
        <p className="min-w-0 flex-1 truncate text-sm text-white/70">
          {index + 1} / {items.length} · {item.filename}
        </p>
        {item.downloadUrl ? (
          <a
            href={item.downloadUrl}
            className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-sm hover:bg-white/20"
          >
            <Download className="size-4" />
            Download
          </a>
        ) : null}
      </div>

      <div
        className="relative flex min-h-0 flex-1 touch-pan-y items-center justify-center select-none"
        onTouchStart={(e) => {
          touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
        }}
        onTouchEnd={(e) => {
          const start = touch.current;
          touch.current = null;
          if (!start) return;
          const dx = e.changedTouches[0].clientX - start.x;
          const dy = e.changedTouches[0].clientY - start.y;
          if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) {
            if (dx < 0 && index < items.length - 1) onIndex(index + 1);
            if (dx > 0 && index > 0) onIndex(index - 1);
          } else if (dy > 120 && Math.abs(dy) > Math.abs(dx)) {
            onClose();
          }
        }}
      >
        {item.thumbUrl && loaded !== item.id ? (
          // biome-ignore lint/performance/noImgElement: signed GCS URLs
          <img
            src={item.thumbUrl}
            alt=""
            draggable={false}
            className="absolute max-h-full max-w-full object-contain blur-sm"
          />
        ) : null}
        {/* biome-ignore lint/performance/noImgElement: signed GCS URLs */}
        <img
          key={`${item.id}-${attempt}`}
          src={attempt ? `${item.src}?retry=${attempt}` : item.src}
          alt={item.filename}
          draggable={false}
          onLoad={() => {
            setLoaded(item.id);
            setFailed(null);
          }}
          onError={() => setFailed(item.id)}
          className={cn(
            "relative max-h-full max-w-full object-contain transition-opacity",
            loaded === item.id ? "opacity-100" : "opacity-0",
          )}
        />
        {failed === item.id ? (
          <div className="absolute flex flex-col items-center gap-2 rounded-xl bg-black/70 px-4 py-3 text-sm">
            Couldn't load this photo.
            <button
              type="button"
              onClick={() => {
                setFailed(null);
                setAttempt((n) => n + 1);
              }}
              className="rounded-full bg-white px-3 py-1 font-medium text-slate-900"
            >
              Retry
            </button>
          </div>
        ) : loaded !== item.id ? (
          <Loader2 className="absolute size-6 animate-spin text-white/60" />
        ) : null}

        {index > 0 ? (
          <button
            type="button"
            aria-label="Previous photo"
            onClick={() => onIndex(index - 1)}
            className="absolute top-1/2 left-2 hidden -translate-y-1/2 rounded-full bg-black/40 p-2 hover:bg-black/60 sm:block"
          >
            <ChevronLeft className="size-6" />
          </button>
        ) : null}
        {index < items.length - 1 ? (
          <button
            type="button"
            aria-label="Next photo"
            onClick={() => onIndex(index + 1)}
            className="absolute top-1/2 right-2 hidden -translate-y-1/2 rounded-full bg-black/40 p-2 hover:bg-black/60 sm:block"
          >
            <ChevronRight className="size-6" />
          </button>
        ) : null}
      </div>

      {onToggleLove ? (
        <div className="flex justify-center px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <button
            type="button"
            onClick={() => onToggleLove(item.id)}
            disabled={readOnly}
            aria-pressed={isLoved}
            aria-label={
              isLoved ? "Remove from favourites" : "Add to favourites"
            }
            className={cn(
              "inline-flex items-center gap-2 rounded-full px-6 py-3 text-base font-medium transition active:scale-95 disabled:opacity-60",
              isLoved ? "bg-rose-500 text-white" : "bg-white text-slate-900",
            )}
          >
            <Heart
              className={cn("size-5", isLoved ? "fill-white" : "text-rose-500")}
            />
            {isLoved ? "Loved" : "Love this"}
          </button>
        </div>
      ) : null}
    </div>
  );
}
