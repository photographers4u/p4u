import { type NextRequest, NextResponse } from "next/server";
import { getAuthSession } from "@/server/auth/session";
import {
  isPhotographerAccount,
  listStudioMemberships,
} from "@/server/services/studio";

/**
 * Photographers manage their account and work in P4U Studio. Redirecting
 * here, before anything renders, stops the old client dashboard layout from
 * flashing on screen (prefetched shells, post-login hops, emailed links).
 */
const STUDIO_DESTINATIONS: Record<string, string> = {
  "/account": "/studio/settings?tab=account",
  "/account/security": "/studio/settings?tab=security",
  "/dashboard": "/studio",
};

export async function proxy(request: NextRequest) {
  const destination = STUDIO_DESTINATIONS[request.nextUrl.pathname];
  if (!destination) return NextResponse.next();

  const session = await getAuthSession({ headers: request.headers });
  if (!session?.user) return NextResponse.next();
  if (!(await isPhotographerAccount(session.user.id))) {
    // Team members (editor, crew...) work in someone else's studio but keep
    // their own client account pages.
    if (
      request.nextUrl.pathname === "/dashboard" &&
      (await listStudioMemberships(session.user.id)).length > 0
    ) {
      return NextResponse.redirect(new URL("/studio", request.url));
    }
    return NextResponse.next();
  }

  const url = new URL(destination, request.url);
  // Keep incoming params, e.g. the email-change confirmation result.
  for (const [key, value] of request.nextUrl.searchParams) {
    if (key !== "tab") url.searchParams.set(key, value);
  }
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/account", "/account/security", "/dashboard"],
};
