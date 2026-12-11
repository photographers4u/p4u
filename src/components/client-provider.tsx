"use client";

import dynamic from "next/dynamic";
import posthog from "posthog-js";
import type React from "react";
import { useEffect, useRef } from "react";
import { authClient } from "@/lib/auth-client";
import { NotificationsProvider } from "@/lib/notifications-context";
import { getContactEmail } from "@/lib/phone";
import { resetPostHog } from "@/lib/posthog-consent";
import { ImpersonationBanner } from "./impersonation-banner";
import { Toaster } from "./ui/sonner";

const NextTopLoader = dynamic(() => import("nextjs-toploader"), {
  ssr: false,
});

/**
 * Keeps PostHog's identity in step with the better-auth session. Covers every
 * sign-in path (password, magic link, email/phone OTP) and reloads of an
 * already signed-in user, and resets on sign-out. Renders nothing.
 */
function PostHogIdentify() {
  const { data, isPending } = authClient.useSession();
  const identifiedId = useRef<string | null>(null);

  const userId = data?.user.id;
  const email = getContactEmail(data?.user.email);
  const name = data?.user.name;
  const role = data?.user.role;
  const isImpersonating = Boolean(data?.session.impersonatedBy);

  useEffect(() => {
    if (isPending) return;

    if (!userId) {
      // Only the transition out of an identified session resets; an anonymous
      // page load keeps its anonymous id and history.
      if (identifiedId.current) {
        resetPostHog();
        identifiedId.current = null;
      }
      return;
    }

    // An admin impersonating a user stays attributed to themselves.
    if (isImpersonating) return;

    if (identifiedId.current && identifiedId.current !== userId) {
      resetPostHog();
    }
    posthog.identify(userId, {
      ...(email ? { email } : {}),
      ...(name ? { name } : {}),
      ...(role ? { role } : {}),
    });
    identifiedId.current = userId;
  }, [isPending, userId, email, name, role, isImpersonating]);

  return null;
}

const ClientProvider = ({ children }: { children: React.ReactNode }) => {
  return (
    <>
      <PostHogIdentify />
      <NextTopLoader color="#1f6cf0" showSpinner={false} />
      <NotificationsProvider>{children}</NotificationsProvider>
      <ImpersonationBanner />
      <Toaster position="top-center" />
    </>
  );
};

export default ClientProvider;
