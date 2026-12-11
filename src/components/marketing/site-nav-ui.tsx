"use client";

import Link from "next/link";

/**
 * Shared header pieces for the site navbar and the P4U Studio landing navbar,
 * so both share one look: Inter, a tall white bar, plain text links, a dark
 * pill button.
 */

/**
 * Narrower side padding from 1024px to 1279px: the bar holds five controls
 * plus the wordmark and runs out of room at the page's usual 96px gutter.
 */
export const navBarClass =
  "mx-auto flex h-20 max-w-[1680px] items-center justify-between gap-6 px-4 sm:px-8 lg:px-12 xl:px-24";

export const navLinkClass =
  "flex h-11 items-center gap-1.5 px-3 text-[17px] whitespace-nowrap xl:px-4 text-neutral-900 transition hover:text-neutral-500 group-data-transparent/nav:text-white group-data-transparent/nav:hover:text-white/75";

export const navPillDark =
  "inline-flex h-12 items-center justify-center rounded-full bg-neutral-900 px-6 text-[15px] whitespace-nowrap xl:px-8 font-medium text-white transition hover:bg-neutral-700 group-data-transparent/nav:bg-white group-data-transparent/nav:text-neutral-900 group-data-transparent/nav:hover:bg-white/85";

export const navRoundButton =
  "flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-neutral-100 text-neutral-900 transition hover:bg-neutral-200 focus-visible:ring-4 focus-visible:ring-neutral-300 focus-visible:outline-none data-[state=open]:bg-neutral-200 group-data-transparent/nav:bg-white/15 group-data-transparent/nav:text-white group-data-transparent/nav:backdrop-blur-md group-data-transparent/nav:hover:bg-white/25";

export function NavLogo({ label }: { label: string }) {
  return (
    <Link href="/" className="flex items-center gap-2.5">
      {/* biome-ignore lint/performance/noImgElement: tiny static logo */}
      <img src="/logo-192.png" alt="" className="size-8" />
      <span className="text-xl font-medium tracking-tight text-neutral-900 transition-colors group-data-transparent/nav:text-white sm:text-2xl">
        {label}
      </span>
    </Link>
  );
}
