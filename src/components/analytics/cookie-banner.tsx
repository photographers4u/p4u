"use client";

import { Cookie, X } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { getConsent, setConsent } from "@/lib/analytics/client";
import {
  type AnalyticsConsent,
  OPEN_COOKIE_SETTINGS_EVENT,
} from "@/lib/analytics/consent";
import { cn } from "@/lib/utils";

/**
 * Cookie notice. Analytics runs by default; the banner explains it and lets
 * the visitor decline (which also erases what was recorded). Shown until a
 * choice is made, and again from the footer's "Cookie settings" link.
 */
export function CookieBanner() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState<AnalyticsConsent | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const saved = getConsent();
    setChoice(saved);
    setOpen(saved === null);

    const reopen = () => {
      setChoice(getConsent());
      setOpen(true);
    };
    window.addEventListener(OPEN_COOKIE_SETTINGS_EVENT, reopen);
    return () => window.removeEventListener(OPEN_COOKIE_SETTINGS_EVENT, reopen);
  }, []);

  if (!open || pathname?.startsWith("/admin") || pathname?.startsWith("/s/"))
    return null;

  async function choose(consent: AnalyticsConsent) {
    setSaving(true);
    await setConsent(consent);
    setChoice(consent);
    setSaving(false);
    setOpen(false);
  }

  return (
    <section
      aria-label="Cookie settings"
      className={cn(
        "fixed inset-x-3 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-[70] md:inset-x-auto md:bottom-6 md:left-6 md:max-w-md",
        "rounded-2xl border border-neutral-200 bg-white p-5 text-neutral-900 shadow-[0_18px_50px_-12px_rgba(15,23,42,0.35)]",
      )}
    >
      <div className="flex items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-neutral-100">
          <Cookie className="size-4.5 text-neutral-700" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-semibold">We use cookies</h2>
          <p className="mt-1.5 text-sm leading-relaxed text-neutral-600">
            Essential cookies keep you signed in. Analytics cookies show us
            which areas, devices and pages use Photographers4U so we can make it
            better. We never sell this data. Read our{" "}
            <Link
              href={"/cookie-policy" as Route}
              className="font-medium text-neutral-900 underline underline-offset-2"
            >
              cookie policy
            </Link>
            .
          </p>
          {choice ? (
            <p className="mt-2 text-xs text-neutral-500">
              Analytics is currently{" "}
              <strong className="font-medium text-neutral-700">
                {choice === "granted" ? "on" : "off"}
              </strong>
              .
            </p>
          ) : null}
        </div>
        {choice ? (
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close cookie settings"
            className="-mt-1 -mr-1 flex size-8 shrink-0 items-center justify-center rounded-full text-neutral-500 transition hover:bg-neutral-100"
          >
            <X className="size-4" />
          </button>
        ) : null}
      </div>

      <div className="mt-4 flex flex-wrap gap-2 sm:pl-12">
        <button
          type="button"
          disabled={saving}
          onClick={() => choose("granted")}
          className="inline-flex h-10 flex-1 items-center justify-center rounded-full bg-neutral-900 px-5 text-sm font-medium text-white transition hover:bg-neutral-700 disabled:opacity-60"
        >
          Accept all
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={() => choose("denied")}
          className="inline-flex h-10 flex-1 items-center justify-center rounded-full border border-neutral-300 bg-white px-5 text-sm font-medium text-neutral-900 transition hover:bg-neutral-50 disabled:opacity-60"
        >
          Decline analytics
        </button>
      </div>
    </section>
  );
}

/** Footer link that reopens the banner. */
export function CookieSettingsButton({ className }: { className?: string }) {
  return (
    <button
      type="button"
      onClick={() =>
        window.dispatchEvent(new CustomEvent(OPEN_COOKIE_SETTINGS_EVENT))
      }
      className={className}
    >
      Cookie settings
    </button>
  );
}
