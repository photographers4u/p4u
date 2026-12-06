"use client";

import {
  ArrowUpRight,
  CalendarCheck,
  CalendarDays,
  Camera,
  Database,
  Eye,
  FileText,
  Film,
  FolderOpen,
  Images,
  Inbox,
  LayoutDashboard,
  type LucideIcon,
  MessagesSquare,
  PackageCheck,
  PlayCircle,
  ReceiptIndianRupee,
  Settings,
  Star,
  Users,
  Wallet,
} from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { NotificationBell } from "@/components/notification-bell";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { getInitials, STUDIO_NAME } from "@/lib/studio";
import { cn } from "@/lib/utils";

type NavItem = {
  title: string;
  url: string;
  icon: LucideIcon;
  exact?: boolean;
  badgeKey?: "requests" | "followUps";
};

type NavBadges = Partial<Record<"requests" | "followUps", number>>;

const workItems: NavItem[] = [
  { title: "Dashboard", url: "/studio", icon: LayoutDashboard, exact: true },
  { title: "Enquiries", url: "/studio/enquiries", icon: Inbox },
  {
    title: "Follow-ups",
    url: "/studio/follow-ups",
    icon: CalendarCheck,
    badgeKey: "followUps",
  },
  { title: "Quotations", url: "/studio/quotations", icon: FileText },
  { title: "Projects", url: "/studio/projects", icon: FolderOpen },
  { title: "Crew schedule", url: "/studio/schedule", icon: CalendarDays },
  { title: "Post production", url: "/studio/post-production", icon: Film },
  { title: "Deliverables", url: "/studio/deliverables", icon: PackageCheck },
  {
    title: "Client requests",
    url: "/studio/requests",
    icon: MessagesSquare,
    badgeKey: "requests",
  },
  { title: "Data backup", url: "/studio/data", icon: Database },
  { title: "Invoices", url: "/studio/invoices", icon: ReceiptIndianRupee },
  { title: "Finances", url: "/studio/finances", icon: Wallet },
];

/** The photographer's public Photographers4U listing, managed from here. */
function getProfileItems(listing: StudioListing): NavItem[] {
  if (!listing) {
    return [
      {
        title: "List on Photographers4U",
        url: "/studio/profile/setup",
        icon: Camera,
      },
    ];
  }
  if (!listing.approved) {
    return [
      { title: "Profile & review", url: "/studio/profile", icon: Camera },
    ];
  }
  return [
    { title: "Profile", url: "/studio/profile", icon: Camera, exact: true },
    { title: "Portfolio", url: "/studio/profile/portfolio", icon: Images },
    { title: "Profile insights", url: "/studio/profile/insights", icon: Eye },
    { title: "Reviews", url: "/studio/reviews", icon: Star },
  ];
}

export type StudioListing = {
  approved: boolean;
  slug: string | null;
} | null;

const studioItems: NavItem[] = [
  { title: "Team", url: "/studio/team", icon: Users },
  { title: "Settings", url: "/studio/settings", icon: Settings },
  { title: "How it works", url: "/studio/how-it-works", icon: PlayCircle },
];

function isActive(pathname: string, item: NavItem) {
  if (item.exact) return pathname === item.url;
  return pathname === item.url || pathname.startsWith(`${item.url}/`);
}

function NavGroup({
  label,
  items,
  badges = {},
}: {
  label: string;
  items: NavItem[];
  badges?: NavBadges;
}) {
  const pathname = usePathname();
  const { isMobile, setOpenMobile } = useSidebar();

  return (
    <SidebarGroup>
      <SidebarGroupLabel>{label}</SidebarGroupLabel>
      <SidebarGroupContent>
        <SidebarMenu>
          {items.map((item) => {
            const Icon = item.icon;

            return (
              <SidebarMenuItem key={item.title}>
                <SidebarMenuButton
                  asChild
                  tooltip={item.title}
                  isActive={isActive(pathname, item)}
                  className="data-[active=true]:bg-primary/10 data-[active=true]:text-primary"
                >
                  <Link
                    href={item.url as Route}
                    onClick={() => isMobile && setOpenMobile(false)}
                  >
                    <Icon className="size-4" />
                    <span>{item.title}</span>
                  </Link>
                </SidebarMenuButton>
                {item.badgeKey && (badges[item.badgeKey] ?? 0) > 0 && (
                  <SidebarMenuBadge className="rounded-full bg-primary px-1.5 text-[11px] font-semibold text-primary-foreground">
                    {badges[item.badgeKey]}
                  </SidebarMenuBadge>
                )}
              </SidebarMenuItem>
            );
          })}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );
}

export function StudioSidebar({
  studioName,
  studioKind,
  userName,
  userImage,
  badges,
  listing,
}: {
  badges?: NavBadges;
  listing: StudioListing;
  studioName: string;
  studioKind: "solo" | "studio";
  userName: string;
  userImage?: string | null;
}) {
  return (
    <Sidebar collapsible="offcanvas">
      <SidebarHeader className="flex-row items-center gap-2 border-b border-sidebar-border px-3 py-4">
        <Link href="/studio" className="flex min-w-0 items-center gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary text-sm font-bold text-primary-foreground shadow-sm shadow-primary/30">
            P4U
          </span>
          <span className="min-w-0">
            <span className="block text-sm font-semibold leading-tight">
              {STUDIO_NAME}
            </span>
            <span className="block truncate text-xs text-muted-foreground">
              {studioName}
            </span>
          </span>
        </Link>
        <NotificationBell
          align="start"
          className="ml-auto hidden size-9 shrink-0 md:inline-flex"
        />
      </SidebarHeader>

      <SidebarContent>
        <NavGroup label="Work" items={workItems} badges={badges} />
        <NavGroup label="P4U profile" items={getProfileItems(listing)} />
        <NavGroup
          label={studioKind === "studio" ? "Studio" : "Workspace"}
          items={studioItems}
        />
      </SidebarContent>

      <SidebarFooter className="border-t border-sidebar-border">
        <Link
          href={listing?.slug ? `/p/${listing.slug}` : "/"}
          target={listing?.slug ? "_blank" : undefined}
          className="flex items-center justify-between rounded-lg px-2 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground"
        >
          {listing?.slug ? "View my public profile" : "Photographers4U.com"}
          <ArrowUpRight className="size-3.5" />
        </Link>
        <div className="flex items-center gap-3 rounded-lg px-2 py-2">
          {userImage ? (
            // biome-ignore lint/performance/noImgElement: tiny remote avatar
            <img
              src={userImage}
              alt=""
              className="size-8 rounded-full object-cover"
            />
          ) : (
            <span
              className={cn(
                "flex size-8 items-center justify-center rounded-full",
                "bg-primary/10 text-xs font-semibold text-primary",
              )}
            >
              {getInitials(userName) || "?"}
            </span>
          )}
          <span className="min-w-0">
            <span className="block truncate text-sm font-medium">
              {userName}
            </span>
            <span className="block text-xs text-muted-foreground">Owner</span>
          </span>
        </div>
      </SidebarFooter>
    </Sidebar>
  );
}
