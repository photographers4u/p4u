import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { isAdminPanelRole } from "@/lib/admin-role";
import { getAuthSession } from "@/server/auth/session";
import { becomePhotographer } from "@/server/services/studio";

/**
 * "Become a photographer" entry point (also the post-signup callback for
 * photographer registrations): marks the account as a photographer, sets
 * up its Studio, and hands over to profile setup inside P4U Studio.
 */
export default async function OnboardingPage() {
  const session = await getAuthSession({ headers: await headers() });

  if (!session?.user) {
    redirect("/login?callbackUrl=/onboarding");
  }

  if (isAdminPanelRole(session.user.role)) {
    redirect("/admin");
  }

  await becomePhotographer(session.user.id);
  redirect("/studio/profile/setup");
}
