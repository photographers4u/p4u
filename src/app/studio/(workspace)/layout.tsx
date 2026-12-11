import { headers } from "next/headers";
import { PostHogStudioGroup } from "@/components/studio/posthog-studio-group";
import { StudioSidebar } from "@/components/studio/studio-sidebar";
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import { STUDIO_NAME } from "@/lib/studio";
import { collections } from "@/server/db";
import { studioBillingDal } from "@/server/db/dal/studio-billing";
import { getStudioPageContext } from "@/server/services/studio";
import { countDueFollowUps } from "@/server/services/studio-pipeline";

export default async function StudioWorkspaceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, studio } = await getStudioPageContext(await headers());
  const [openRequests, photographer, dueFollowUps, subscription] =
    await Promise.all([
      collections.studioClientRequest.countDocuments({
        studioId: studio.id,
        status: "open",
      }),
      collections.photographer.findOne(
        { userId: user.id },
        { projection: { status: 1, isPublished: 1, slug: 1, locationCity: 1 } },
      ),
      countDueFollowUps(studio.id),
      studioBillingDal.getLatestSubscription(studio.id),
    ]);
  const approved =
    !!photographer &&
    (photographer.status === "approved" || photographer.isPublished);

  return (
    <TooltipProvider delayDuration={200}>
      <PostHogStudioGroup
        studioId={studio.id}
        studioName={studio.name}
        city={photographer?.locationCity ?? studio.city ?? null}
        plan={subscription ? (subscription.plan?.name ?? "unknown") : "free"}
        planStatus={subscription?.status ?? null}
        photographerStatus={photographer?.status ?? "no_profile"}
      />
      <SidebarProvider
        style={{ "--sidebar-width": "16rem" } as React.CSSProperties}
      >
        <StudioSidebar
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
          </header>
          <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6 lg:px-10 lg:py-10">
            {children}
          </div>
        </SidebarInset>
      </SidebarProvider>
    </TooltipProvider>
  );
}
