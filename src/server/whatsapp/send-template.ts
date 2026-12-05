import "server-only";

import {
  WHATSAPP_TEMPLATES,
  type WhatsAppTemplateKey,
} from "@/config/whatsapp-templates";
import { normalizePhoneNumber } from "@/lib/phone";
import {
  listTemplates,
  sendTemplate,
  type WaTemplate,
  wabridgeConfigured,
} from "@/server/whatsapp/wabridge";

const TEMPLATE_CACHE_MS = 10 * 60_000;
let cache: { at: number; templates: WaTemplate[] } | null = null;
const warned = new Set<string>();

async function approvedTemplate(name: string) {
  if (!cache || Date.now() - cache.at > TEMPLATE_CACHE_MS) {
    cache = { at: Date.now(), templates: await listTemplates() };
  }
  return cache.templates.find(
    (template) =>
      template.name === name && template.status.toUpperCase() === "APPROVED",
  );
}

/** WhatsApp rejects empty or multi-line variables; keep them short and flat. */
function cleanVariable(value: string) {
  const flat = value.replace(/\s+/g, " ").trim();
  return (flat || "-").slice(0, 200);
}

/**
 * Sends one of the templates in `config/whatsapp-templates`. Returns false
 * (without throwing) when WaBridge isn't configured, the template isn't
 * approved yet, or the number isn't a valid mobile: notifications are
 * best-effort and must never break the action that triggered them.
 */
export async function sendWhatsAppTemplate(
  phone: string | null | undefined,
  key: WhatsAppTemplateKey,
  variables: string[],
) {
  const to = phone ? normalizePhoneNumber(phone) : null;
  if (!to || !wabridgeConfigured()) return false;

  const { name } = WHATSAPP_TEMPLATES[key];
  try {
    const template = await approvedTemplate(name);
    if (!template) {
      if (!warned.has(name)) {
        warned.add(name);
        console.warn(
          `[whatsapp] template ${name} isn't approved yet; skipping`,
        );
      }
      return false;
    }
    await sendTemplate(
      to.replace(/\D/g, ""),
      template.id,
      variables.map(cleanVariable),
    );
    return true;
  } catch (error) {
    console.error(`[whatsapp] sending ${name} failed`, error);
    return false;
  }
}
