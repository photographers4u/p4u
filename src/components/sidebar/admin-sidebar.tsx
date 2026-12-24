"use client";

import {
  BellRing,
  Building2,
  Camera,
  CreditCard,
  Globe,
  Inbox,
  LayoutDashboard,
  MousePointerClick,
  Star,
  Trophy,
  UserRound,
  Users,
} from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import type * as React from "react";
import { SignOutButton } from "@/components/sign-out-button";
import { Badge } from "@/components/ui/badge";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { siteConfig } from "@/config/site";
import {
  type AdminPermission,
  hasAdminPermission,
} from "@/lib/admin-permissions";
import type { AuthClientUser } from "@/lib/auth-client";
import { NavMain } from "./nav-main";

const dashboardItem = {
  title: "Dashboard",
  url: "/admin" as Route,
  // Every admin page lives under /admin, so only highlight the
  // dashboard on its own page.
  exact: true,
  icon: LayoutDashboard,
};

// All analytics in one group: acquisition (traffic), demand (engagement)
// and the studio CRM.
const insightsGroup = {
  label: "Insights",
  items: [
    {
      title: "Website traffic",
      url: "/admin/traffic" as Route,
      icon: Globe,
    },
    {
      title: "Engagement",
      url: "/admin/engagement" as Route,
      icon: MousePointerClick,
    },
    {
      title: "P4U Studio",
      url: "/admin/studio" as Route,
      // Subscriptions has its own item, so don't highlight both.
      exact: true,
      icon: Building2,
    },
  ],
};

const photographersGroup = {
  label: "Photographers",
  items: [
    {
      title: "All photographers",
      url: "/admin/photographers" as Route,
      icon: Camera,
    },
    {
      title: "Studios",
      url: "/admin/studios" as Route,
      icon: Building2,
    },
  ],
};

const subscriptionsItem = {
  title: "Subscriptions",
  url: "/admin/studio/subscriptions" as Route,
  icon: CreditCard,
  permission: "billing.view" as AdminPermission,
};

const teamGroup = {
  label: "People",
  items: [
    {
      title: "Users",
      url: "/admin/users" as Route,
      icon: UserRound,
    },
    {
      title: "Staff accounts",
      url: "/admin/team" as Route,
      icon: Users,
    },
  ],
};

// Items the signed-in role lacks the permission for are hidden; every page
// and API enforces the same permission server-side.
const reviewsItem = {
  title: "Client reviews",
  url: "/admin/reviews" as Route,
  icon: Star,
  permission: "reviews.moderate" as AdminPermission,
};

const billingItem = {
  title: "Plans & billing",
  url: "/admin/billing" as Route,
  icon: CreditCard,
  permission: "plans.manage" as AdminPermission,
};

const notificationsItem = {
  title: "Notifications",
  url: "/admin/notifications" as Route,
  icon: BellRing,
  permission: "notifications.send" as AdminPermission,
};

const teamPerformanceItem = {
  title: "Team performance",
  url: "/admin/performance" as Route,
  icon: Trophy,
  permission: "staff.view_performance" as AdminPermission,
};

const roleLabels: Record<string, string> = {
  admin: "Admin",
  sales: "Sales",
};

export function AdminSidebar({
  user,
  reviewQueueCount,
  ...props
}: React.ComponentProps<typeof Sidebar> & {
  user: AuthClientUser;
  /** Profiles waiting on a staff decision (submitted + pending verification). */
  reviewQueueCount: number;
}) {
  const { isMobile, setOpenMobile } = useSidebar();
  const overviewItems = hasAdminPermission(user.role, "photographer.review")
    ? [
        dashboardItem,
        {
          title: "Review queue",
          url: "/admin/review" as Route,
          icon: Inbox,
          badge: reviewQueueCount,
        },
      ]
    : [dashboardItem];
  const visibleTeamItems = [
    ...(hasAdminPermission(user.role, teamPerformanceItem.permission)
      ? [teamPerformanceItem]
      : []),
    ...teamGroup.items,
    ...(hasAdminPermission(user.role, notificationsItem.permission)
      ? [notificationsItem]
      : []),
  ];

  const handleNavigate = () => {
    if (isMobile) {
      setOpenMobile(false);
    }
  };

  return (
    <Sidebar collapsible="offcanvas" {...props}>
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild className="p-1.5">
              <Link
                href="/admin"
                onClick={handleNavigate}
                className="flex items-center gap-2"
              >
                {/* biome-ignore lint/performance/noImgElement: tiny static logo */}
                <img src="/logo-192.png" alt="" className="size-6 shrink-0" />
                <span className="text-base font-semibold">
                  {siteConfig.name} Admin
                </span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent>
        <NavMain label="Work" items={overviewItems} />
        {hasAdminPermission(user.role, "analytics.view") ? (
          <NavMain
            label={insightsGroup.label}
            items={
              hasAdminPermission(user.role, subscriptionsItem.permission)
                ? [...insightsGroup.items, subscriptionsItem]
                : insightsGroup.items
            }
          />
        ) : null}
        <NavMain
          label={photographersGroup.label}
          items={[
            ...photographersGroup.items,
            ...(hasAdminPermission(user.role, reviewsItem.permission)
              ? [reviewsItem]
              : []),
          ]}
        />
        {hasAdminPermission(user.role, billingItem.permission) ? (
          <NavMain label="Revenue" items={[billingItem]} />
        ) : null}
        <NavMain label={teamGroup.label} items={visibleTeamItems} />
      </SidebarContent>

      <SidebarFooter>
        <div className="flex items-center justify-between gap-2 rounded-lg border border-border/60 bg-muted/15 p-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-foreground">
              {user.name}
            </p>
            <Badge variant="outline" className="mt-1">
              {roleLabels[user.role ?? ""] ?? "Staff"}
            </Badge>
          </div>
          <SignOutButton />
        </div>
      </SidebarFooter>
    </Sidebar>
  );
}
