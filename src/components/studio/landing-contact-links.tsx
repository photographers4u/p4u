import { Phone } from "lucide-react";
import { InstagramGlyph, WhatsAppGlyph } from "@/components/brand-icons";
import { formatPhoneNumber } from "@/lib/phone";
import type { LandingContacts } from "@/lib/studio";
import { cn } from "@/lib/utils";

/** Instagram / WhatsApp / call buttons under a photographer's enquiry form. */
export function LandingContactLinks({
  contacts,
  studioName,
  compact = false,
}: {
  contacts: LandingContacts;
  studioName: string;
  /** Smaller variant for the phone preview in the editor. */
  compact?: boolean;
}) {
  const { instagram, whatsapp, phone } = contacts;
  const links = [
    instagram && {
      key: "instagram",
      href: `https://instagram.com/${instagram}`,
      label: `@${instagram}`,
      title: `${studioName} on Instagram`,
      icon: InstagramGlyph,
      tone: "hover:border-pink-300 hover:text-pink-600",
      external: true,
    },
    whatsapp && {
      key: "whatsapp",
      href: `https://wa.me/${whatsapp.replace(/\D/g, "")}?text=${encodeURIComponent(`Hi ${studioName}! I'd like to know more about your photography.`)}`,
      label: "WhatsApp",
      title: `Chat with ${studioName} on WhatsApp`,
      icon: WhatsAppGlyph,
      tone: "hover:border-emerald-300 hover:text-emerald-600",
      external: true,
    },
    phone && {
      key: "phone",
      href: `tel:${phone}`,
      label: formatPhoneNumber(phone),
      title: `Call ${studioName}`,
      icon: Phone,
      tone: "hover:border-primary/40 hover:text-primary",
      external: false,
    },
  ].filter((link) => !!link);

  if (links.length === 0) return null;

  return (
    <div className={compact ? "space-y-1.5" : "space-y-3"}>
      <p
        className={cn(
          "text-center font-medium text-muted-foreground",
          compact ? "text-[9px]" : "text-xs",
        )}
      >
        Prefer to talk directly?
      </p>
      <div
        className={cn(
          "flex flex-wrap justify-center",
          compact ? "gap-1" : "gap-2",
        )}
      >
        {links.map(
          ({ key, href, label, title, icon: Icon, tone, external }) => (
            <a
              key={key}
              href={href}
              title={title}
              aria-label={title}
              {...(external
                ? { target: "_blank", rel: "noopener noreferrer" }
                : {})}
              className={cn(
                "inline-flex items-center rounded-full border border-slate-200 bg-white font-medium text-slate-700 transition-colors",
                compact
                  ? "gap-1 px-2 py-1 text-[9px]"
                  : "gap-2 px-3.5 py-2 text-sm",
                tone,
              )}
            >
              <Icon className={compact ? "size-2.5" : "size-4"} />
              {label}
            </a>
          ),
        )}
      </div>
    </div>
  );
}
