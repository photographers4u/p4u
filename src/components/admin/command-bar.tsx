"use client";

import {
  ArrowRight,
  BellRing,
  Building2,
  Camera,
  CornerDownLeft,
  CreditCard,
  Globe,
  Inbox,
  LayoutDashboard,
  LoaderCircle,
  type LucideIcon,
  MousePointerClick,
  Search,
  Trophy,
  UserRound,
  Users,
} from "lucide-react";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import {
  type AdminPermission,
  hasAdminPermission,
} from "@/lib/admin-permissions";
import { apiClient } from "@/lib/api-client";
import { getProfileInitials } from "@/lib/photographer-presentation";
import { cn } from "@/lib/utils";
import type {
  AdminSearchPhotographer,
  AdminSearchUser,
} from "@/server/db/dal/admin-search";

type Destination = {
  key: string;
  group: string;
  title: string;
  subtitle?: string;
  href: Route;
  icon?: LucideIcon;
  avatar?: { src: string | null; name: string | null };
};

const PAGES: (Omit<Destination, "group" | "key"> & {
  permission: AdminPermission;
  keywords: string;
})[] = [
  {
    title: "Dashboard",
    href: "/admin" as Route,
    icon: LayoutDashboard,
    permission: "panel.access",
    keywords: "home overview",
  },
  {
    title: "Review queue",
    href: "/admin/review" as Route,
    icon: Inbox,
    permission: "photographer.review",
    keywords: "approve verify pending submitted hold inbox",
  },
  {
    title: "Photographers",
    href: "/admin/photographers" as Route,
    icon: Camera,
    permission: "photographer.view",
    keywords: "profiles list",
  },
  {
    title: "Studios",
    href: "/admin/studios" as Route,
    icon: Building2,
    permission: "photographer.view",
    keywords: "p4u studio crm workspaces active",
  },
  {
    title: "Engagement",
    href: "/admin/engagement" as Route,
    icon: MousePointerClick,
    permission: "analytics.view",
    keywords: "views enquiries contacts",
  },
  {
    title: "Website traffic",
    href: "/admin/traffic" as Route,
    icon: Globe,
    permission: "analytics.view",
    keywords: "visitors analytics sources speed",
  },
  {
    title: "P4U Studio",
    href: "/admin/studio" as Route,
    icon: Building2,
    permission: "analytics.view",
    keywords: "crm bookings",
  },
  {
    title: "Studio subscriptions",
    href: "/admin/studio/subscriptions" as Route,
    icon: CreditCard,
    permission: "billing.view",
    keywords: "billing plans payments cashfree revenue mrr trial",
  },
  {
    title: "Plans & billing",
    href: "/admin/billing" as Route,
    icon: CreditCard,
    permission: "plans.manage",
    keywords: "plans pricing subscriptions cashfree revenue mrr transactions",
  },
  {
    title: "Users",
    href: "/admin/users" as Route,
    icon: UserRound,
    permission: "panel.access",
    keywords: "accounts people",
  },
  {
    title: "Notifications",
    href: "/admin/notifications" as Route,
    icon: BellRing,
    permission: "notifications.send",
    keywords: "announce broadcast push message send everyone",
  },
  {
    title: "Staff accounts",
    href: "/admin/team" as Route,
    icon: Users,
    permission: "staff.view",
    keywords: "team admins sales",
  },
  {
    title: "Team performance",
    href: "/admin/performance" as Route,
    icon: Trophy,
    permission: "staff.view_performance",
    keywords: "leaderboard audit activity",
  },
];

const SEARCH_MIN_LENGTH = 2;
const SEARCH_DEBOUNCE_MS = 200;

/**
 * ⌘K / Ctrl+K from anywhere in the admin panel: jump to a page, or find a
 * photographer or user by name or email.
 */
export function AdminCommandBar({ role }: { role: string | null | undefined }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [isSearching, setIsSearching] = useState(false);
  const [results, setResults] = useState<{
    photographers: AdminSearchPhotographer[];
    users: AdminSearchUser[];
  }>({ photographers: [], users: [] });
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((value) => !value);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (!open) {
      setQuery("");
      setResults({ photographers: [], users: [] });
    }
  }, [open]);

  // Debounced server search; the latest query wins.
  useEffect(() => {
    const term = query.trim();
    if (term.length < SEARCH_MIN_LENGTH) {
      setResults({ photographers: [], users: [] });
      setIsSearching(false);
      return;
    }

    let cancelled = false;
    setIsSearching(true);
    const timer = window.setTimeout(async () => {
      try {
        const response = await apiClient.admin.search.$get({
          query: { q: term },
        });
        if (!cancelled && response.ok) {
          setResults(await response.json());
        }
      } finally {
        if (!cancelled) setIsSearching(false);
      }
    }, SEARCH_DEBOUNCE_MS);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query]);

  const destinations = useMemo<Destination[]>(() => {
    const term = query.trim().toLowerCase();
    const pages = PAGES.filter(
      (page) =>
        hasAdminPermission(role, page.permission) &&
        (!term ||
          page.title.toLowerCase().includes(term) ||
          page.keywords.includes(term)),
    ).map(({ permission: _p, keywords: _k, ...page }) => ({
      ...page,
      key: `page-${page.href}`,
      group: "Go to",
    }));

    const photographers = results.photographers.map((entry) => ({
      key: `photographer-${entry.id}`,
      group: "Photographers",
      title: entry.name ?? "Untitled profile",
      subtitle: [entry.locationCity, entry.status?.replaceAll("_", " ")]
        .filter(Boolean)
        .join(" · "),
      href: `/admin/photographer/${entry.id}` as Route,
      avatar: { src: entry.avatar, name: entry.name },
    }));

    const users = results.users.map((entry) => ({
      key: `user-${entry.id}`,
      group: "Users",
      title: entry.name,
      subtitle: entry.email,
      href: `/admin/users?q=${encodeURIComponent(entry.email)}` as Route,
      icon: UserRound,
    }));

    return [...photographers, ...users, ...pages];
  }, [query, results, role]);

  useEffect(() => {
    listRef.current
      ?.querySelector<HTMLElement>(`[data-index="${activeIndex}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [activeIndex]);

  const safeIndex = Math.min(activeIndex, Math.max(0, destinations.length - 1));

  function go(destination: Destination | undefined) {
    if (!destination) return;
    setOpen(false);
    router.push(destination.href);
  }

  let lastGroup = "";

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex h-9 w-full max-w-xs items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-500 transition-colors hover:border-slate-300 hover:text-slate-700"
      >
        <Search className="size-4" />
        <span className="flex-1 text-left">Search or jump to…</span>
        <kbd className="rounded border border-slate-200 px-1.5 font-sans text-[11px]">
          ⌘K
        </kbd>
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="top-[15vh] max-w-[calc(100%-2rem)] translate-y-0 sm:max-w-xl gap-0 overflow-hidden p-0">
          <DialogTitle className="sr-only">Search the admin panel</DialogTitle>
          <div className="flex items-center gap-3 border-b border-slate-200 px-4">
            {isSearching ? (
              <LoaderCircle className="size-4 animate-spin text-slate-400" />
            ) : (
              <Search className="size-4 text-slate-400" />
            )}
            <input
              autoFocus
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setActiveIndex(0);
              }}
              onKeyDown={(event) => {
                if (event.key === "ArrowDown") {
                  event.preventDefault();
                  setActiveIndex((index) =>
                    Math.min(destinations.length - 1, index + 1),
                  );
                } else if (event.key === "ArrowUp") {
                  event.preventDefault();
                  setActiveIndex((index) => Math.max(0, index - 1));
                } else if (event.key === "Enter") {
                  event.preventDefault();
                  go(destinations[safeIndex]);
                }
              }}
              placeholder="Search photographers, users, or pages"
              className="h-12 flex-1 bg-transparent text-sm text-slate-950 outline-none placeholder:text-slate-400"
            />
          </div>

          <div ref={listRef} className="max-h-[50vh] overflow-y-auto p-2">
            {destinations.length === 0 ? (
              <p className="px-3 py-8 text-center text-sm text-slate-500">
                {isSearching ? "Searching…" : "No matches"}
              </p>
            ) : (
              destinations.map((destination, index) => {
                const showGroup = destination.group !== lastGroup;
                lastGroup = destination.group;
                const Icon = destination.icon;
                return (
                  <div key={destination.key}>
                    {showGroup ? (
                      <p className="px-3 pt-2 pb-1 text-xs font-medium text-slate-400">
                        {destination.group}
                      </p>
                    ) : null}
                    <button
                      type="button"
                      data-index={index}
                      onMouseMove={() => setActiveIndex(index)}
                      onClick={() => go(destination)}
                      className={cn(
                        "flex w-full items-center gap-3 rounded-md px-3 py-2 text-left text-sm",
                        index === safeIndex
                          ? "bg-slate-100 text-slate-950"
                          : "text-slate-700",
                      )}
                    >
                      {destination.avatar ? (
                        <span className="flex size-7 shrink-0 items-center justify-center overflow-hidden rounded-full bg-slate-100 text-[10px] font-semibold text-slate-600">
                          {destination.avatar.src ? (
                            // biome-ignore lint/performance/noImgElement: uploaded assets are stored on an external host
                            <img
                              src={destination.avatar.src}
                              alt=""
                              className="size-full object-cover"
                            />
                          ) : (
                            getProfileInitials(destination.avatar.name)
                          )}
                        </span>
                      ) : Icon ? (
                        <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-slate-50 text-slate-500 ring-1 ring-black/5">
                          <Icon className="size-3.5" />
                        </span>
                      ) : null}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">
                          {destination.title}
                        </span>
                        {destination.subtitle ? (
                          <span className="block truncate text-xs text-slate-500 capitalize">
                            {destination.subtitle}
                          </span>
                        ) : null}
                      </span>
                      {index === safeIndex ? (
                        <CornerDownLeft className="size-3.5 text-slate-400" />
                      ) : (
                        <ArrowRight className="size-3.5 text-transparent" />
                      )}
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
