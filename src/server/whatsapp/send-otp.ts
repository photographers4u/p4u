import "server-only";

import { env } from "@/lib/env";

/**
 * Sends a sign-in code through the WhatsApp Business Cloud API (Meta).
 *
 * Requires an approved template in the "Authentication" category with a
 * "Copy code" button. Meta's authentication templates take the code twice:
 * once for the body `{{1}}` and once for the button's URL parameter.
 *
 * Docs: https://developers.facebook.com/docs/whatsapp/business-management-api/authentication-templates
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

function isConfigured() {
  return Boolean(
    env.WHATSAPP_ACCESS_TOKEN &&
      env.WHATSAPP_PHONE_NUMBER_ID &&
      env.WHATSAPP_OTP_TEMPLATE_NAME,
  );
}

export async function sendWhatsAppOtp(phoneNumber: string, code: string) {
  if (!isConfigured()) {
    if (env.NODE_ENV === "production") {
      throw new WhatsAppSendError(
        "WhatsApp OTP is not configured (WHATSAPP_* env vars are missing).",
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
