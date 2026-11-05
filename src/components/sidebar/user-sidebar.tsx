"use client";

import {
  Bookmark,
  Camera,
  Compass,
  Fan,
  House,
  LayoutDashboard,
  User as UserIcon,
} from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import type * as React from "react";
import {
  Sidebar,
  SidebarContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { siteConfig } from "@/config/site";
import { getPhotographerStatusViewModel } from "@/lib/photographer-presentation";
import type { Photographer } from "@/zod/schema/photographer";
import { NavMain } from "./nav-main";

type SidebarGroupData = {
  label: string;
  cta?: React.ReactNode;
  items: React.ComponentProps<typeof NavMain>["items"];
};

const exploreGroup: SidebarGroupData = {
  label: "Explore",
  items: [
    {
      title: "Home",
      url: "/" as Route,
      icon: House,
    },
    {
      title: "Explore photographers",
      url: "/photographers" as Route,
      icon: Compass,
    },
  ],
};

const accountGroup: SidebarGroupData = {
  label: "Account",
  items: [
    {
      title: "Account",
      url: "/account" as Route,
      icon: UserIcon,
      children: [
        {
          title: "Profile",
          url: "/account" as Route,
        },
        {
          title: "Security",
          url: "/account/security" as Route,
        },
      ],
    },
  ],
};

function getDashboardData(): SidebarGroupData {
  return {
    label: "Dashboard",
    items: [
      {
        title: "Saved photographers",
        url: "/dashboard/bookmarks" as Route,
        icon: Bookmark,
      },
    ],
  };
}

function getPhotographerGroup(
  photographer: Photographer | null,
): SidebarGroupData {
  if (!photographer) {
    return {
      label: "Photographer",
      items: [
        {
          title: "Start onboarding",
          url: "/onboarding" as Route,
          icon: Camera,
        },
      ],
    };
  }

  const photographerStatus = getPhotographerStatusViewModel(photographer);

  // Approved photographers run everything (profile, portfolio, pricing,
  // enquiries, projects) from P4U Studio.
  const items = photographerStatus.shouldRedirectOnboardingToPortfolio
    ? [
        {
          title: "P4U Studio",
          url: "/studio" as Route,
          icon: LayoutDashboard,
        },
        {
          title: "Edit P4U profile",
          url: "/studio/profile" as Route,
          icon: Camera,
        },
      ]
    : [
        {
          title: "Complete onboarding",
          url: "/onboarding" as Route,
          icon: Camera,
        },
      ];

  return {
    label: "Photographer",
    items,
  };
}

export function UserSidebar({
  photographer,
  ...props
}: React.ComponentProps<typeof Sidebar> & {
  photographer: Photographer | null;
}) {
  const { isMobile, setOpenMobile } = useSidebar();
  const groups: SidebarGroupData[] = [
    exploreGroup,
    getDashboardData(),
    getPhotographerGroup(photographer),
    accountGroup,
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
                href="/"
                onClick={handleNavigate}
                className="flex items-center gap-2"
              >
                <Fan className="size-5 animate-spin" />
                <span className="text-base font-semibold">
                  {siteConfig.name}
                </span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent>
        {groups.map((group) => (
          <NavMain
            key={group.label}
            label={group.label}
            cta={group.cta}
            items={group.items}
          />
        ))}
      </SidebarContent>
    </Sidebar>
  );
}
