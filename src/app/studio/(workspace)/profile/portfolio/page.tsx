import type { Metadata } from "next";
import { headers } from "next/headers";
import { PhotographerImagesManager } from "@/components/dashboard/photographer-images-manager";
import { ProfileNav } from "@/components/studio/profile-nav";
import { getApprovedPhotographerPanelData } from "@/server/services/photographer-panel";

export const metadata: Metadata = { title: "Portfolio" };

export default async function StudioPortfolioPage() {
  const { onboarding, photographer } = await getApprovedPhotographerPanelData(
    await headers(),
  );

  return (
    <div className="space-y-8">
      <ProfileNav
        active="portfolio"
        subtitle="Upload your work and pin up to 5 photos so they show first on your profile."
        publicSlug={photographer.isPublished ? photographer.slug : null}
      />

      <PhotographerImagesManager initialUploads={onboarding.uploads} />
    </div>
  );
}
