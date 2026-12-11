import { siteConfig } from "@/config/site";

const WHATSAPP_NUMBER = siteConfig.contact.phone.replace(/\D/g, "");

const CLIENT_MESSAGE =
  "Hi Photographers4U! I'd like some help finding a photographer.";
const STUDIO_MESSAGE =
  "Hi Photographers4U! I'm a photographer and I'd like to know more about P4U Studio.";

/** Pages that sell P4U Studio to photographers rather than serve clients. */
const STUDIO_SALES_PATHS = ["/p4u-studio", "/pricing"];

export function isStudioSalesPath(pathname: string) {
  return STUDIO_SALES_PATHS.some(
    (path) => pathname === path || pathname.startsWith(`${path}/`),
  );
}

/** wa.me link to our team, pre-filled for a client or a photographer. */
export function whatsAppChatUrl(audience: "client" | "photographer") {
  const text = audience === "photographer" ? STUDIO_MESSAGE : CLIENT_MESSAGE;
  return `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(text)}`;
}
