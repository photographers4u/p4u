"use client";

import { usePathname } from "next/navigation";
import { WhatsAppGlyph } from "@/components/brand-icons";
import { siteConfig } from "@/config/site";
import { cn } from "@/lib/utils";

const WHATSAPP_NUMBER = siteConfig.contact.phone.replace(/\D/g, "");
const PREFILLED_MESSAGE =
  "Hi Photographers4U! I'd like some help finding a photographer.";
const WHATSAPP_URL = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(PREFILLED_MESSAGE)}`;

// Work areas with their own dense UI where a floating bubble gets in the way.
// Photographer-branded client pages (enquiry landing, deliveries, client
// portal, quotations, invoices) belong to the photographer, not to us.
const HIDDEN_PREFIXES = [
  "/admin",
  "/studio",
  "/book/",
  "/d/",
  "/portal/",
  "/q/",
  "/i/",
  "/review/",
  "/s/",
];

export function WhatsAppFloatButton() {
  const pathname = usePathname();

  if (HIDDEN_PREFIXES.some((prefix) => pathname.startsWith(prefix))) {
    return null;
  }

  return (
    <a
      href={WHATSAPP_URL}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Chat with us on WhatsApp"
      // On mobile it sits above the bottom tab bar (most public pages have one).
      className={cn(
        "group fixed right-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-40 flex items-center gap-2 rounded-full bg-[#25D366] p-3.5 text-white shadow-[0_10px_30px_-8px_rgba(37,211,102,0.6)] transition hover:bg-[#1ebe5b] hover:shadow-[0_14px_36px_-8px_rgba(37,211,102,0.75)] focus-visible:ring-4 focus-visible:ring-[#25D366]/40 focus-visible:outline-none active:scale-95 sm:right-6 md:bottom-6",
      )}
    >
      <span
        aria-hidden
        className="absolute inset-0 animate-ping rounded-full bg-[#25D366] opacity-20 motion-reduce:hidden [animation-duration:2.5s]"
      />
      <WhatsAppGlyph className="relative size-7" />
      <span className="relative hidden max-w-0 overflow-hidden text-sm font-semibold whitespace-nowrap transition-all duration-300 group-hover:max-w-40 group-hover:pr-1 md:inline">
        Chat with us
      </span>
    </a>
  );
}
