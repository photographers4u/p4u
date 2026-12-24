import { headers } from "next/headers";
import { NotificationBell } from "@/components/notification-bell";
import { PostHogStudioGroup } from "@/components/studio/posthog-studio-group";
import { StudioSidebar } from "@/components/studio/studio-sidebar";
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import { STUDIO_NAME } from "@/lib/studio";
import { studioBillingDal } from "@/server/db/dal/studio-billing";
import { getStudioPageContext } from "@/server/services/studio";
import { getStudioShell } from "@/server/services/studio-views";

export default async function StudioWorkspaceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, studio, access } = await getStudioPageContext(
    await headers(),
    "schedule.view",
  );
  const [{ badges, studios, listing }, subscription] = await Promise.all([
    getStudioShell(user.id, access),
    studioBillingDal.getLatestSubscription(studio.id),
  ]);

  return (
    <TooltipProvider delayDuration={200}>
      <PostHogStudioGroup
        studioId={studio.id}
        studioName={studio.name}
        city={listing?.city ?? studio.city ?? null}
        plan={subscription ? (subscription.plan?.name ?? "unknown") : "free"}
        planStatus={subscription?.status ?? null}
        photographerStatus={listing?.status ?? "no_profile"}
      />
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
          badges={badges}
          listing={
            listing ? { approved: listing.approved, slug: listing.slug } : null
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
