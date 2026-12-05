"use client";

import { ChevronDown } from "lucide-react";
import type { Route } from "next";
import Image from "next/image";
import Link from "next/link";
import { type ReactNode, useEffect, useState } from "react";
import { cn } from "@/lib/utils";

/**
 * Shared header pieces for the site navbar and the P4U Studio landing navbar,
 * so both share one look: Inter, a tall white bar, plain text links, a dark
 * pill button and a full-width mega menu.
 */

export const navBarClass =
  "mx-auto flex h-20 max-w-[1680px] items-center justify-between px-4 sm:px-8 lg:px-24";

export const navLinkClass =
  "flex h-11 items-center gap-1.5 px-3 text-[17px] whitespace-nowrap xl:px-4 text-neutral-900 transition hover:text-neutral-500 group-data-transparent/nav:text-white group-data-transparent/nav:hover:text-white/75";

export const navPillDark =
  "inline-flex h-12 items-center justify-center rounded-full bg-neutral-900 px-6 text-[15px] whitespace-nowrap xl:px-8 font-medium text-white transition hover:bg-neutral-700 group-data-transparent/nav:bg-white group-data-transparent/nav:text-neutral-900 group-data-transparent/nav:hover:bg-white/85";

export const navRoundButton =
  "flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-neutral-100 text-neutral-900 transition hover:bg-neutral-200 focus-visible:ring-4 focus-visible:ring-neutral-300 focus-visible:outline-none data-[state=open]:bg-neutral-200 group-data-transparent/nav:bg-white/15 group-data-transparent/nav:text-white group-data-transparent/nav:backdrop-blur-md group-data-transparent/nav:hover:bg-white/25";

export const RESOURCES_COMPANY: { label: string; href: string }[] = [
  { label: "About us", href: "/about-us" },
  { label: "Request a demo", href: "/contact" },
  { label: "Why join Photographers4U", href: "/join-us" },
];

export const RESOURCES_MORE: { label: string; href: string }[] = [
  { label: "Contact", href: "/contact" },
  { label: "Terms of service", href: "/terms" },
  { label: "Privacy policy", href: "/privacy-policy" },
];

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

export function NavMenuTrigger({
  label,
  open,
  onToggle,
  onHover,
}: {
  label: string;
  open: boolean;
  onToggle: () => void;
  onHover: () => void;
}) {
  return (
    <button
      type="button"
      aria-expanded={open}
      onClick={onToggle}
      onMouseEnter={onHover}
      className={navLinkClass}
    >
      {label}
      <ChevronDown
        className={cn(
          "size-4 text-neutral-400 transition-transform group-data-transparent/nav:text-white/70",
          open && "rotate-180",
        )}
      />
    </button>
  );
}

/** Open/close state for a header mega menu; Escape closes it. */
export function useMegaMenu<K extends string>() {
  const [menu, setMenu] = useState<K | null>(null);

  useEffect(() => {
    if (!menu) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenu(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menu]);

  return {
    menu,
    open: (key: K) => setMenu(key),
    close: () => setMenu(null),
    toggle: (key: K) => setMenu((current) => (current === key ? null : key)),
  };
}

/** Full-width dropdown panel that hangs under the header (desktop only). */
export function MegaMenuPanel({ children }: { children: ReactNode }) {
  return (
    <div className="absolute inset-x-0 top-full hidden border-b border-neutral-200 bg-white shadow-[0_24px_48px_-24px_rgba(0,0,0,0.18)] lg:block">
      {children}
    </div>
  );
}

export function ResourcesPanel({ onNavigate }: { onNavigate: () => void }) {
  const column = (title: string, items: { label: string; href: string }[]) => (
    <div>
      <p className="text-[17px] text-neutral-400">{title}</p>
      <ul className="mt-6 space-y-4">
        {items.map((item) => (
          <li key={item.label}>
            <Link
              href={item.href as Route}
              onClick={onNavigate}
              className="text-[17px] text-neutral-900 hover:text-neutral-500"
            >
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );

  return (
    <div className="mx-auto grid max-w-6xl gap-10 px-6 py-12 lg:grid-cols-[0.7fr_0.7fr_1.6fr]">
      {column("Company", RESOURCES_COMPANY)}
      {column("More", RESOURCES_MORE)}
      <div className="relative">
        <div className="relative aspect-[16/11] w-full overflow-hidden rounded-2xl bg-neutral-100">
          <Image
            src="/marketing/photographer-team.webp"
            alt="A team of photographers at work in a bright studio"
            fill
            sizes="(min-width: 1024px) 560px, 100vw"
            className="object-cover"
          />
        </div>
        <p className="absolute top-6 left-6 max-w-sm text-2xl leading-snug font-medium text-neutral-900">
          “Built with photographers, for photographers.”
        </p>
      </div>
    </div>
  );
}
