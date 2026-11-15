"use client";

import { ArrowRight, ChevronLeft, ChevronRight, Sparkles } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ExplorePhotographerCard } from "@/components/explore-photographer-card";
import { cn } from "@/lib/utils";
import type { PublicPhotographerExploreEntry } from "@/server/services/photographer";

export const ALL_PHOTOGRAPHERS_ANCHOR_ID = "all-photographers";
export const FEATURED_PHOTOGRAPHERS_HREF = "/photographers/featured";

const FEATURED_PREVIEW_LIMIT = 10;

export function FeaturedPhotographersRow({
  photographers,
}: {
  photographers: PublicPhotographerExploreEntry[];
}) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [canScrollPrev, setCanScrollPrev] = useState(false);
  const [canScrollNext, setCanScrollNext] = useState(false);

  const updateScrollState = useCallback(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;

    setCanScrollPrev(scroller.scrollLeft > 4);
    setCanScrollNext(
      scroller.scrollLeft + scroller.clientWidth < scroller.scrollWidth - 4,
    );
  }, []);

  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;

    updateScrollState();
    scroller.addEventListener("scroll", updateScrollState, { passive: true });
    const resizeObserver = new ResizeObserver(updateScrollState);
    resizeObserver.observe(scroller);

    return () => {
      scroller.removeEventListener("scroll", updateScrollState);
      resizeObserver.disconnect();
    };
  }, [updateScrollState]);

  function scrollByPage(direction: 1 | -1) {
    const scroller = scrollerRef.current;
    if (!scroller) return;

    scroller.scrollBy({
      left: direction * scroller.clientWidth * 0.9,
      behavior: "smooth",
    });
  }

  if (photographers.length === 0) {
    return null;
  }

  const visiblePhotographers = photographers.slice(0, FEATURED_PREVIEW_LIMIT);

  const previewImages = photographers
    .map((photographer) => photographer.uploads[0]?.imageUrl)
    .filter((url): url is string => Boolean(url))
    .slice(0, 2);

  return (
    <section aria-labelledby="featured-photographers-heading">
      <div className="mb-4 flex items-end justify-between gap-4">
        <div>
          <h2
            id="featured-photographers-heading"
            className="flex items-center gap-2 text-xl font-semibold text-slate-950 sm:text-2xl"
          >
            <Link
              href={FEATURED_PHOTOGRAPHERS_HREF}
              className="group inline-flex items-center gap-2"
            >
              Featured photographers
             
              <span className="flex size-8 items-center justify-center rounded-full bg-slate-100 text-slate-700 transition group-hover:bg-slate-200">
                <ArrowRight className="size-4" />
              </span>
            </Link>
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Hand-picked by our team for standout work and reliability
          </p>
        </div>

        <div className="hidden shrink-0 items-center gap-2 sm:flex">
          <ScrollButton
            label="Previous featured photographers"
            disabled={!canScrollPrev}
            onClick={() => scrollByPage(-1)}
          >
            <ChevronLeft className="size-4" />
          </ScrollButton>
          <ScrollButton
            label="Next featured photographers"
            disabled={!canScrollNext}
            onClick={() => scrollByPage(1)}
          >
            <ChevronRight className="size-4" />
          </ScrollButton>
        </div>
      </div>

      <div
        ref={scrollerRef}
        className="-mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pb-2 scrollbar-none sm:mx-0 sm:scroll-px-0 sm:gap-4 sm:px-0"
      >
        {visiblePhotographers.map((photographer, index) => (
          <div
            key={photographer.id}
            className="w-[72%] shrink-0 snap-start sm:w-[calc((100%-1rem)/2)] md:w-[calc((100%-2rem)/3)] xl:w-[calc((100%-3rem)/4)]"
          >
            <ExplorePhotographerCard
              photographer={photographer}
              imageMode="cover"
              priority={index < 2}
            />
          </div>
        ))}

        <Link
          href={FEATURED_PHOTOGRAPHERS_HREF}
          className="group flex w-[45%] shrink-0 snap-start flex-col items-center justify-center gap-4 rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-[0_6px_24px_-14px_rgba(15,23,42,0.3)] transition hover:shadow-[0_10px_32px_-14px_rgba(15,23,42,0.4)] sm:w-[calc((100%-1rem)/2)] md:w-[calc((100%-2rem)/3)] xl:w-[calc((100%-3rem)/4)]"
        >
          {previewImages.length > 0 ? (
            <div className="relative h-24 w-32">
              {previewImages.map((src, index) => (
                // biome-ignore lint/performance/noImgElement: photographer uploads are stored on an external host
                <img
                  key={src}
                  src={src}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  className={cn(
                    "absolute size-20 rounded-xl border-4 border-white object-cover shadow-md transition-transform duration-300",
                    index === 0
                      ? "top-2 left-0 -rotate-6 group-hover:-rotate-12"
                      : "top-0 right-0 rotate-6 group-hover:rotate-12",
                  )}
                />
              ))}
            </div>
          ) : null}
          <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-900">
            See all featured
            <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
          </span>
          {photographers.length > FEATURED_PREVIEW_LIMIT ? (
            <span className="-mt-2 text-xs text-slate-500">
              {photographers.length} hand-picked photographers
            </span>
          ) : null}
        </Link>
      </div>
    </section>
  );
}

function ScrollButton({
  children,
  disabled,
  label,
  onClick,
}: {
  children: React.ReactNode;
  disabled: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="flex size-8 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-800 shadow-sm transition hover:scale-105 hover:shadow disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:scale-100"
    >
      {children}
    </button>
  );
}
