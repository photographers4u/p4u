import type { NextRequest } from "next/server";
import { hasAdminPermission } from "@/lib/admin-permissions";
import { getAuthSession } from "@/server/auth/session";
import { getTrafficLive } from "@/server/services/admin-site-analytics";

/** Polled by the live panel on the Website traffic overview. */
export async function GET(request: NextRequest) {
  const session = await getAuthSession({ headers: request.headers });
  if (
    !session?.user ||
    !hasAdminPermission(session.user.role, "analytics.view")
  ) {
    return new Response("Not found", { status: 404 });
  }
  return Response.json(await getTrafficLive(), {
    headers: { "Cache-Control": "no-store" },
  });
}
