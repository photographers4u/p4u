import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getAuthSession } from "@/server/auth/session";
import { isPhotographerAccount } from "@/server/services/studio";

/**
 * Post-login hub: photographers work from P4U Studio, everyone else lands
 * on their saved photographers.
 */
export default async function DashboardIndexPage() {
  const session = await getAuthSession({ headers: await headers() });

  if (session?.user && (await isPhotographerAccount(session.user.id))) {
    redirect("/studio");
  }

  redirect("/dashboard/bookmarks");
}
