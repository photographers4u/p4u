import "server-only";

import { env } from "@/lib/env";

/**
 * WaBridge (web.wabridge.com) client - the same WhatsApp number and account
 * Salio uses. Every call is a JSON POST with the credentials in the body
 * ("app-key", "auth-key", device_id); replies look like { status, message,
 * data }. Templates are sent by their numeric template id with positional
 * variables (variables[0] fills {{1}}).
 *
 * Ported from salonOS `salio-api/src/integrations/wabridge/WaBridgeClient.ts`.
 */

const TIMEOUT_MS = 15_000;

export class WaBridgeError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "WaBridgeError";
  }
}

export const wabridgeConfigured = () =>
  Boolean(
    env.WABRIDGE_APP_KEY && env.WABRIDGE_AUTH_KEY && env.WABRIDGE_DEVICE_ID,
  );

type WaBridgeReply<T> = {
  status?: boolean;
  message?: string;
  data?: T;
};

async function call<T>(
  endpoint: string,
  body: Record<string, unknown>,
): Promise<WaBridgeReply<T>> {
  if (!wabridgeConfigured()) {
    throw new WaBridgeError("WaBridge is not configured");
  }

  const url = `${env.WABRIDGE_BASE_URL.replace(/\/+$/, "")}/${endpoint}`;
  let response: Response;

  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        "app-key": env.WABRIDGE_APP_KEY,
        "auth-key": env.WABRIDGE_AUTH_KEY,
        device_id: env.WABRIDGE_DEVICE_ID,
        ...body,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    throw new WaBridgeError(
      `Could not reach WaBridge: ${(error as Error).message}`,
    );
  }

  const json = (await response.json().catch(() => ({}))) as WaBridgeReply<T>;

  if (!response.ok || !json.status) {
    // `body` never contains the keys (they are only added to the request).
    console.error("[wabridge] Call failed", {
      endpoint,
      status: response.status,
      message: json.message,
    });
    throw new WaBridgeError(
      json.message || `WaBridge answered HTTP ${response.status}`,
      response.status,
    );
  }

  return json;
}

export type WaTemplate = {
  id: string;
  name: string;
  category: string;
  status: string;
  bodyText: string;
  buttons: { type: string; text: string }[];
};

type RawTemplate = {
  id?: string | number;
  name?: string;
  category?: string;
  status?: string;
  components?: {
    type?: string;
    text?: string;
    buttons?: { type?: string; text?: string }[];
  }[];
};

/** Templates on the WaBridge account (all statuses). */
export async function listTemplates(limit = 100): Promise<WaTemplate[]> {
  const reply = await call<{ data?: unknown[] } | unknown[]>("gettemplate", {
    limit,
  });
  const raw = (
    Array.isArray(reply.data)
      ? reply.data
      : ((reply.data as { data?: unknown[] } | undefined)?.data ?? [])
  ) as RawTemplate[];

  return raw.map((template) => {
    const components = template.components ?? [];

    return {
      id: String(template.id ?? ""),
      name: template.name ?? "",
      category: template.category ?? "",
      status: template.status ?? "",
      bodyText: components.find((c) => c.type === "BODY")?.text ?? "",
      buttons: (
        components.find((c) => c.type === "BUTTONS")?.buttons ?? []
      ).map((button) => ({
        type: button.type ?? "",
        text: button.text ?? "",
      })),
    };
  });
}

/**
 * Sends an approved template by id. `buttonVariables` fills dynamic buttons,
 * e.g. the code for an authentication template's copy-code button.
 */
export async function sendTemplate(
  to: string,
  templateId: string,
  variables: string[],
  buttonVariables: string[] = [],
) {
  await call("createmessage", {
    destination_number: to,
    template_id: templateId,
    variables,
    button_variable: buttonVariables,
    media: "",
    message: "",
  });
}
