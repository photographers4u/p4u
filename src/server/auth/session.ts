import "server-only";

import { notFound } from "next/navigation";
import { cache } from "react";
import {
  type AdminPermission,
  hasAdminPermission,
} from "@/lib/admin-permissions";
import type { AuthClientSession } from "@/lib/auth-client";
import { auth } from "@/server/auth";

type GetAuthSessionInput = {
  headers: Headers;
};

const freshSessionQuery = {
  disableCookieCache: true,
} as const;

const getCachedAuthSession = cache(async (headers: Headers) => {
  return auth.api.getSession({
    headers,
    query: freshSessionQuery,
  });
});

export async function getAuthSession({
  headers,
}: GetAuthSessionInput): Promise<AuthClientSession | null> {
  return getCachedAuthSession(headers);
}

/**
 * The signed-in staff session, or a 404 when the visitor lacks `permission`
 * (default: any admin-panel access). 404 rather than 403 so the admin panel's
 * pages do not reveal that they exist.
 */
export async function getAdminAuthSession({
  headers,
  permission = "panel.access",
}: GetAuthSessionInput & { permission?: AdminPermission }) {
  const session = await getAuthSession({ headers });

  if (!session?.user || !hasAdminPermission(session.user.role, permission)) {
    notFound();
  }

  return session;
}
