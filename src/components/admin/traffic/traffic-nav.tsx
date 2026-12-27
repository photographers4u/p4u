"use client";

import type { Route } from "next";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { cn } from "@/lib/utils";

export const TRAFFIC_TABS = [
  { href: "/admin/traffic", label: "Overview" },
  { href: "/admin/traffic/audience", label: "Audience" },
  { href: "/admin/traffic/photographers", label: "Photographers" },
  { href: "/admin/traffic/funnel", label: "Funnel" },
  { href: "/admin/traffic/journeys", label: "Journeys" },
  { href: "/admin/traffic/onboarding", label: "Onboarding" },
  { href: "/admin/traffic/search", label: "Search demand" },
  { href: "/admin/traffic/speed", label: "Speed" },
  { href: "/admin/traffic/retention", label: "Retention" },
] as const;

/** Tabs that keep the current filters (date range and segment). */
export function TrafficNav() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const query = searchParams.toString();

  return (
    <nav
      aria-label="Website traffic sections"
      className="-mx-1 flex gap-1 overflow-x-auto border-b border-slate-200 px-1"
    >
      {TRAFFIC_TABS.map((tab) => {
        const active =
          tab.href === "/admin/traffic"
            ? pathname === tab.href
            : pathname === tab.href || pathname.startsWith(`${tab.href}/`);
        return (
          <Link
            key={tab.href}
            href={`${tab.href}${query ? `?${query}` : ""}` as Route}
            aria-current={active ? "page" : undefined}
            className={cn(
              "-mb-px border-b-2 px-3 py-2.5 text-sm font-medium whitespace-nowrap transition",
              active
                ? "border-slate-900 text-slate-950"
                : "border-transparent text-slate-500 hover:text-slate-900",
            )}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
