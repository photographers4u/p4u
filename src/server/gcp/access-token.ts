import "server-only";

import { createSign } from "node:crypto";
import { env } from "@/lib/env";

/**
 * OAuth access tokens for Google APIs from the GCP_SA_KEY_B64 service
 * account (p4u-app). The app runs on Hostinger, outside GCP, so there is no
 * metadata server; we sign the JWT grant ourselves (no extra dependency).
 */

type ServiceAccount = {
  client_email: string;
  private_key: string;
  project_id?: string;
};

let account: ServiceAccount | null | undefined;

export function gcpServiceAccount(): ServiceAccount | null {
  if (account !== undefined) return account;
  account = env.GCP_SA_KEY_B64
    ? (JSON.parse(
        Buffer.from(env.GCP_SA_KEY_B64, "base64").toString("utf8"),
      ) as ServiceAccount)
    : null;
  return account;
}

const tokens = new Map<string, { value: string; expiresAt: number }>();

export async function gcpAccessToken(scope: string) {
  const cached = tokens.get(scope);
  if (cached && cached.expiresAt > Date.now() + 60_000) return cached.value;
  const sa = gcpServiceAccount();
  if (!sa) throw new Error("GCP_SA_KEY_B64 is not set");

  const now = Math.floor(Date.now() / 1000);
  const encode = (value: object) =>
    Buffer.from(JSON.stringify(value)).toString("base64url");
  const unsigned = `${encode({ alg: "RS256", typ: "JWT" })}.${encode({
    iss: sa.client_email,
    scope,
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600,
  })}`;
  const signature = createSign("RSA-SHA256")
    .update(unsigned)
    .sign(sa.private_key, "base64url");
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${unsigned}.${signature}`,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    throw new Error(`Google auth failed (${response.status})`);
  }
  const json = (await response.json()) as {
    access_token: string;
    expires_in: number;
  };
  tokens.set(scope, {
    value: json.access_token,
    expiresAt: Date.now() + json.expires_in * 1000,
  });
  return json.access_token;
}
