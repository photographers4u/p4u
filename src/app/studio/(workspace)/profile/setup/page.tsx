import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { CreatePhotographerForm } from "@/components/forms/create-photographer-form";
import { StudioPageHeader } from "@/components/studio/studio-ui";
import { formatPhoneNumber, getContactEmail } from "@/lib/phone";
import { getPhotographerStatusViewModel } from "@/lib/photographer-presentation";
import { getAccountOverview } from "@/server/services/account";
import { getCurrentPhotographerOnboarding } from "@/server/services/photographer";
import { getSpecialityFormOptions } from "@/server/services/speciality";
import { getStudioPageContext } from "@/server/services/studio";

export const metadata: Metadata = { title: "List on Photographers4U" };

/**
 * Photographer onboarding (profile, contact, specialities, review photos),
 * moved into Studio from /onboarding.
 */
export default async function StudioProfileSetupPage() {
  const requestHeaders = await headers();
  await getStudioPageContext(requestHeaders, "schedule.view");

  const [account, onboarding, availableSpecialities] = await Promise.all([
    getAccountOverview(requestHeaders),
    getCurrentPhotographerOnboarding(requestHeaders),
    getSpecialityFormOptions(),
  ]);

  if (!account?.user || !onboarding) {
    redirect("/login");
  }

  if (
    getPhotographerStatusViewModel(onboarding)
      .shouldRedirectOnboardingToPortfolio
  ) {
    redirect("/studio/profile");
  }

  return (
    <>
      <StudioPageHeader
        title="List on Photographers4U"
        subtitle="Complete your profile, add specialities and review photos, then submit for approval. Once approved, clients can find and enquire with you."
      />
      <div className="-mx-4 sm:-mx-6 lg:-mx-10">
        <CreatePhotographerForm
          availableSpecialities={availableSpecialities}
          defaultEmail={getContactEmail(
            account.pendingEmail ?? account.user.email,
          )}
          defaultPhone={formatPhoneNumber(account.user.phoneNumber)}
          initialData={onboarding}
        />
      </div>
    </>
  );
}
