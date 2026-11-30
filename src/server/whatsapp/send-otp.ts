import "server-only";

import { SIGN_IN_OTP_EXPIRES_IN_SECONDS } from "@/lib/auth-otp";
import { env } from "@/lib/env";
import {
  listTemplates,
  sendTemplate,
  WaBridgeError,
  wabridgeConfigured,
} from "@/server/whatsapp/wabridge";

/**
 * Sends a sign-in code over WhatsApp, through the first configured provider:
 *
 * 1. WaBridge (WABRIDGE_*): Salio's WhatsApp number and its approved
 *    authentication template, the same setup salonOS uses.
 * 2. WhatsApp Business Cloud API (WHATSAPP_*): a Meta "Authentication"
 *    template with a "Copy code" button. Meta's authentication templates take
 *    the code twice: once for the body `{{1}}` and once for the button's URL
 *    parameter.
 *    Docs: https://developers.facebook.com/docs/whatsapp/business-management-api/authentication-templates
 *
 * With neither, development prints the code to the server log.
 */
export class WhatsAppSendError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = "WhatsAppSendError";
  }
}

function isMetaConfigured() {
  return Boolean(
    env.WHATSAPP_ACCESS_TOKEN &&
      env.WHATSAPP_PHONE_NUMBER_ID &&
      env.WHATSAPP_OTP_TEMPLATE_NAME,
  );
}

const TEMPLATE_CACHE_MS = 10 * 60_000;

let cachedTemplate: {
  at: number;
  id: string;
  isAuthentication: boolean;
  hasCodeButton: boolean;
  hasOwnFullStop: boolean;
} | null = null;

/** Looks up the approved OTP template by name; cached for 10 minutes. */
async function getWaBridgeOtpTemplate() {
  if (cachedTemplate && Date.now() - cachedTemplate.at < TEMPLATE_CACHE_MS) {
    return cachedTemplate;
  }

  const name = env.WABRIDGE_OTP_TEMPLATE;
  const template = (await listTemplates()).find(
    (t) => t.name === name && t.status.toUpperCase() === "APPROVED",
  );

  if (!template) {
    throw new WaBridgeError(
      `WhatsApp OTP template ${name} is not approved on WaBridge yet`,
    );
  }

  cachedTemplate = {
    at: Date.now(),
    id: template.id,
    isAuthentication: template.category.toUpperCase() === "AUTHENTICATION",
    // A copy-code (or URL) button needs the code too.
    hasCodeButton: template.buttons.some((b) => /OTP|COPY|URL/i.test(b.type)),
    // The template may put its own full stop after the variable ("{{1}} .").
    hasOwnFullStop: /\{\{1\}\}\s*\./.test(template.bodyText),
  };

  return cachedTemplate;
}

async function sendViaWaBridge(phoneNumber: string, code: string) {
  const template = await getWaBridgeOtpTemplate();
  const to = phoneNumber.replace(/\D/g, "");
  const buttonVariables = template.hasCodeButton ? [code] : [];

  if (template.isAuthentication) {
    // Authentication template: the body variable is the code alone.
    await sendTemplate(to, template.id, [code], buttonVariables);
    return;
  }

  // Utility-style template whose one variable is a whole sentence.
  const minutes = Math.max(1, Math.round(SIGN_IN_OTP_EXPIRES_IN_SECONDS / 60));
  const sentence = `${code} is your Photographers4U sign-in code. It expires in ${minutes} minutes. Do not share it with anyone.`;

  await sendTemplate(
    to,
    template.id,
    [template.hasOwnFullStop ? sentence.replace(/\.$/, "") : sentence],
    buttonVariables,
  );
}

export async function sendWhatsAppOtp(phoneNumber: string, code: string) {
  if (wabridgeConfigured()) {
    try {
      await sendViaWaBridge(phoneNumber, code);
    } catch (error) {
      // Never log the code itself.
      console.error("[whatsapp] Failed to send OTP via WaBridge", {
        error: (error as Error).message,
      });
      throw new WhatsAppSendError(
        "Couldn't send the WhatsApp code. Please try again.",
        error instanceof WaBridgeError ? error.status : undefined,
      );
    }
    return;
  }

  if (!isMetaConfigured()) {
    if (env.NODE_ENV === "production") {
      throw new WhatsAppSendError(
        "WhatsApp OTP is not configured (WABRIDGE_* or WHATSAPP_* env vars are missing).",
      );
    }

    // Local development without Meta credentials: surface the code in the
    // server log so the flow can still be tested end to end.
    console.info(`[whatsapp:dev] OTP for ${phoneNumber}: ${code}`);
    return;
  }

  const url = `https://graph.facebook.com/${env.WHATSAPP_API_VERSION}/${env.WHATSAPP_PHONE_NUMBER_ID}/messages`;

  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.WHATSAPP_ACCESS_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      recipient_type: "individual",
      // Cloud API wants the number without the leading "+".
      to: phoneNumber.replace(/^\+/, ""),
      type: "template",
      template: {
        name: env.WHATSAPP_OTP_TEMPLATE_NAME,
        language: { code: env.WHATSAPP_OTP_TEMPLATE_LANGUAGE },
        components: [
          {
            type: "body",
            parameters: [{ type: "text", text: code }],
          },
          {
            type: "button",
            sub_type: "url",
            index: "0",
            parameters: [{ type: "text", text: code }],
          },
        ],
      },
    }),
    signal: AbortSignal.timeout(10_000),
  });

  if (!response.ok) {
    const details = await response.json().catch(() => null);
    // Never log the code itself.
    console.error("[whatsapp] Failed to send OTP", {
      status: response.status,
      error: (details as { error?: unknown } | null)?.error ?? details,
    });
    throw new WhatsAppSendError(
      "Couldn't send the WhatsApp code. Please try again.",
      response.status,
      details,
    );
  }
}
