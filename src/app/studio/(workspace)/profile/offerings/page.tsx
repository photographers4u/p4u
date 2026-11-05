import type { Metadata } from "next";
import { headers } from "next/headers";
import { PhotographerOfferingsForm } from "@/components/forms/photographer/offerings";
import { ProfileNav } from "@/components/studio/profile-nav";
import { getApprovedPhotographerPanelData } from "@/server/services/photographer-panel";
import { getSpecialityFormOptions } from "@/server/services/speciality";

export const metadata: Metadata = { title: "Offerings & pricing" };

export default async function StudioOfferingsPage() {
  const requestHeaders = await headers();
  const [{ onboarding, photographer }, availableSpecialities] =
    await Promise.all([
      getApprovedPhotographerPanelData(requestHeaders),
      getSpecialityFormOptions(),
    ]);

  return (
    <div className="space-y-8">
      <ProfileNav
        active="offerings"
        subtitle="The specialities and starting prices clients see on your profile."
        publicSlug={photographer.isPublished ? photographer.slug : null}
      />

      <div className="max-w-4xl">
        <PhotographerOfferingsForm
          availableSpecialities={availableSpecialities}
          onboarding={onboarding}
        />
      </div>
    </div>
  );
}
