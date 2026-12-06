import { headers } from "next/headers";
import { NotificationBell } from "@/components/notification-bell";
import { StudioSidebar } from "@/components/studio/studio-sidebar";
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import { STUDIO_NAME } from "@/lib/studio";
import { studioCan } from "@/lib/studio-permissions";
import { collections } from "@/server/db";
import {
  getStudioByOwner,
  getStudioPageContext,
  listStudioMemberships,
} from "@/server/services/studio";
import { countDueFollowUps } from "@/server/services/studio-pipeline";

export default async function StudioWorkspaceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, studio, access } = await getStudioPageContext(
    await headers(),
    "schedule.view",
  );
  const runsBusiness = studioCan(access.role, "studio.manage");
  const [openRequests, photographer, dueFollowUps, own, memberships] =
    await Promise.all([
      runsBusiness
        ? collections.studioClientRequest.countDocuments({
            studioId: studio.id,
            status: "open",
          })
        : 0,
      collections.photographer.findOne(
        { userId: user.id },
        { projection: { status: 1, isPublished: 1, slug: 1 } },
      ),
      runsBusiness ? countDueFollowUps(studio.id) : 0,
      getStudioByOwner(user.id),
      listStudioMemberships(user.id),
    ]);
  const studios = [
    ...(own
      ? [
          {
            id: own.id,
            name: own.name,
            role: "owner" as const,
            isOwnStudio: true,
          },
        ]
      : []),
    ...memberships.map((m) => ({
      id: m.studio.id,
      name: m.studio.name,
      role: m.role,
      isOwnStudio: false,
    })),
  ];
  const approved =
    !!photographer &&
    (photographer.status === "approved" || photographer.isPublished);

  return (
    <TooltipProvider delayDuration={200}>
      <SidebarProvider
        style={{ "--sidebar-width": "16rem" } as React.CSSProperties}
      >
        <StudioSidebar
          studioId={studio.id}
          role={access.role}
          isOwnStudio={access.isOwnStudio}
          studios={studios}
          studioName={studio.name}
          studioKind={studio.kind}
          userName={user.name}
          userImage={user.image}
          badges={{ requests: openRequests, followUps: dueFollowUps }}
          listing={
            photographer
              ? {
                  approved,
                  slug:
                    approved && photographer.isPublished
                      ? photographer.slug
                      : null,
                }
              : null
          }
        />
        <SidebarInset data-studio className="bg-white">
          <header className="sticky top-0 z-10 flex h-14 items-center gap-3 border-b border-slate-200 bg-white/90 px-4 backdrop-blur md:hidden">
            <SidebarTrigger />
            <span className="text-sm font-semibold">{STUDIO_NAME}</span>
            <NotificationBell className="ml-auto size-9" />
          </header>
          <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6 lg:px-10 lg:py-10">
            {children}
          </div>
        </SidebarInset>
      </SidebarProvider>
    </TooltipProvider>
  );
}
