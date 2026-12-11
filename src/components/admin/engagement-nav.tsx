import type { Route } from "next";
import Link from "next/link";
import { cn } from "@/lib/utils";

const TABS = [
  { key: "marketplace", href: "/admin/engagement", label: "Marketplace" },
  {
    key: "segments",
    href: "/admin/engagement/segments",
    label: "Sales segments",
  },
] as const;

export function EngagementNav({
  active,
}: {
  active: (typeof TABS)[number]["key"];
}) {
  return (
    <nav
      aria-label="Engagement sections"
      className="-mx-1 flex gap-1 overflow-x-auto border-b border-slate-200 px-1"
    >
      {TABS.map((tab) => (
        <Link
          key={tab.key}
          href={tab.href as Route}
          aria-current={tab.key === active ? "page" : undefined}
          className={cn(
            "-mb-px border-b-2 px-3 py-2.5 text-sm font-medium whitespace-nowrap transition",
            tab.key === active
              ? "border-slate-900 text-slate-950"
              : "border-transparent text-slate-500 hover:text-slate-900",
          )}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
