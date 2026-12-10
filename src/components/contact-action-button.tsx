"use client";

import Link from "next/link";
import posthog from "posthog-js";
import { forwardRef, type ReactNode } from "react";
import { trackContactClick } from "@/lib/analytics/client";
import { apiClient } from "@/lib/api-client";
import type { PhotographerContactEventMethod } from "@/zod/schema/photographer-event";

export const ContactActionButton = forwardRef<
  HTMLAnchorElement,
  {
    href: string;
    method: PhotographerContactEventMethod;
    photographerId: string;
    /** True when the visitor is signed in and the click reveals the contact. */
    shouldTrack: boolean;
    className?: string;
    children: ReactNode;
  }
>(function ContactActionButton(
  { href, method, photographerId, shouldTrack, className, children },
  ref,
) {
  function handleClick() {
    const json = { photographerId, method };
    trackContactClick({ photographerId, method, signedIn: shouldTrack });
    posthog.capture("photographer_contact_clicked", {
      photographer_id: photographerId,
      method,
      signed_in: shouldTrack,
    });

    // Signed-out visitors are sent to sign in instead of seeing the number;
    // record that as an attempt so the drop-off at the sign-in wall shows up.
    void (
      shouldTrack
        ? apiClient.photographer.event.contact.$post({ json })
        : apiClient.photographer.event["contact-attempt"].$post({ json })
    ).catch(() => {});
  }

  return (
    <Link ref={ref} href={href} className={className} onClick={handleClick}>
      {children}
    </Link>
  );
});
