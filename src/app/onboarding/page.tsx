import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { isAdminPanelRole } from "@/lib/admin-role";
import { PHOTOGRAPHER_JOIN_PATH } from "@/lib/auth-redirect";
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
    redirect(PHOTOGRAPHER_JOIN_PATH);
  }

  if (isAdminPanelRole(session.user.role)) {
    redirect("/admin");
  }

  // Phone is a photographer's primary contact, so it must be verified (over
  // WhatsApp) before the account is turned into a photographer account.
  if (!session.user.phoneNumberVerified) {
    redirect(PHOTOGRAPHER_JOIN_PATH);
  }

  await becomePhotographer(session.user.id);
  redirect("/studio/profile/setup");
}
