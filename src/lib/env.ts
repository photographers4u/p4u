import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod";

export const env = createEnv({
  server: {
    NODE_ENV: z.enum(["development", "production", "test"]),
    BETTER_AUTH_SECRET: z.string().min(1),
    IMAGEKIT_PRIVATE_KEY: z.string().min(1).optional(),
    IMAGEKIT_PUBLIC_KEY: z.string().min(1).optional(),
    // Where new uploads go. ImageKit until the GCS bucket is set up; existing
    // ImageKit URLs keep working until scripts/migrate-imagekit-to-gcs.ts runs.
    STORAGE_PROVIDER: z.enum(["imagekit", "gcs"]).default("imagekit"),
    GCP_PROJECT_ID: z.string().min(1).optional(),
    /** Firebase project for push, when it isn't the storage project. */
    FIREBASE_PROJECT_ID: z.string().min(1).optional(),
    // Service-account key JSON, base64-encoded (Hostinger isn't on GCP).
    GCP_SA_KEY_B64: z.string().min(1).optional(),
    // Public-read bucket: avatars, portfolio, covers, quote documents.
    GCS_PUBLIC_BUCKET: z.string().min(1).optional(),
    // Private bucket: Contact Sheet originals/edits, read via signed URLs.
    GCS_PRIVATE_BUCKET: z.string().min(1).optional(),
    RESEND_API_KEY: z.string().min(1),
    // Shared secret Cloud Scheduler sends to /api/internal/cron/* (header
    // x-cron-secret). Jobs are disabled while it's unset.
    CRON_SECRET: z.string().min(24).optional(),
    // HMAC key the Cloud Run media worker signs its callbacks with.
    MEDIA_WORKER_SECRET: z.string().min(24).optional(),
    // Cloud Run media worker base URL (Contact Sheet zips).
    MEDIA_WORKER_URL: z.string().url().optional(),
    // Push notifications through Firebase Cloud Messaging, sent with the
    // GCP_SA_KEY_B64 service account (needs "Firebase Cloud Messaging API
    // Admin"). Off until Firebase is set up for the project.
    FIREBASE_PUSH_ENABLED: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
    // Cashfree Subscriptions (UPI Autopay) for Plans & billing. Same
    // merchant account as SalonOS. "test" = sandbox keys, "live" = _LIVE.
    CASHFREE_ENV: z.enum(["test", "live"]).default("test"),
    // GCP project whose Secret Manager holds the Cashfree keys (shared with
    // SalonOS: same merchant account). Secret names are
    // <CASHFREE_SECRET_PREFIX>CASHFREE_{CLIENT_ID,SECRET}_{TEST,LIVE}.
    // The CASHFREE_CLIENT_ID/SECRET env vars below are only a fallback.
    // Not a secret; defaults to SalonOS's project (salio).
    GCP_SECRETS_PROJECT: z.string().min(1).default("flawless-augury-515403-j4"),
    CASHFREE_SECRET_PREFIX: z.string().default("salio-api-"),
    CASHFREE_CLIENT_ID: z.string().min(1).optional(),
    CASHFREE_SECRET: z.string().min(1).optional(),
    CASHFREE_CLIENT_ID_LIVE: z.string().min(1).optional(),
    CASHFREE_SECRET_LIVE: z.string().min(1).optional(),
    // Seller details printed on P4U plan receipts. With a GSTIN set the
    // receipt becomes a tax invoice (prices include 18% GST).
    P4U_BILLING_NAME: z.string().min(1).default("Photographers4U"),
    P4U_BILLING_ADDRESS: z.string().min(1).optional(),
    P4U_GSTIN: z.string().min(15).max(15).optional(),
    MONGODB_URI: z.string().min(1),
    MONGODB_DB_NAME: z.string().min(1).optional(),
    UPSTASH_REDIS_CACHE_ENABLED: z
      .enum(["true", "false"])
      .default("true")
      .transform((value) => value === "true"),
    UPSTASH_REDIS_REST_TOKEN: z.string().min(1).optional(),
    UPSTASH_REDIS_REST_URL: z.string().url().optional(),
    EMAIL_FROM_NAME: z.string().min(1),
    EMAIL_FROM_ADDRESS: z.string().email(),
    // WhatsApp Cloud API (Meta) for phone sign-in codes. Optional in
    // development: without them the code is printed to the server log.
    WHATSAPP_ACCESS_TOKEN: z.string().min(1).optional(),
    WHATSAPP_PHONE_NUMBER_ID: z.string().min(1).optional(),
    WHATSAPP_OTP_TEMPLATE_NAME: z.string().min(1).optional(),
    WHATSAPP_OTP_TEMPLATE_LANGUAGE: z.string().min(1).default("en"),
    WHATSAPP_API_VERSION: z.string().min(1).default("v21.0"),
    // WaBridge (Salio's WhatsApp number) for phone sign-in codes. Takes
    // precedence over the WHATSAPP_* (Meta) settings when its keys are set.
    WABRIDGE_BASE_URL: z.string().url().default("https://web.wabridge.com/api"),
    WABRIDGE_APP_KEY: z.string().min(1).optional(),
    WABRIDGE_AUTH_KEY: z.string().min(1).optional(),
    WABRIDGE_DEVICE_ID: z.string().min(1).optional(),
    WABRIDGE_OTP_TEMPLATE: z.string().min(1).default("otp_auth_template"),
    // App Store / Play Store review sign-in: this one number (E.164) signs in
    // with this fixed code and no WhatsApp message is sent. Leave unset to
    // disable. Use a number the business owns, and give both to the stores
    // in their "sign-in required" review notes.
    AUTH_REVIEW_PHONE_NUMBER: z
      .string()
      .regex(/^\+91[6-9]\d{9}$/)
      .optional(),
    AUTH_REVIEW_OTP_CODE: z
      .string()
      .regex(/^\d{6}$/)
      .optional(),
  },
  client: {
    NEXT_PUBLIC_BASE_URL: z.string().min(1),
    // Base URL public media is served from: the Cloud CDN domain, or
    // https://storage.googleapis.com/<GCS_PUBLIC_BUCKET> without a CDN.
    NEXT_PUBLIC_MEDIA_BASE_URL: z.string().url().optional(),
  },
  runtimeEnv: {
    NODE_ENV: process.env.NODE_ENV,
    IMAGEKIT_PRIVATE_KEY: process.env.IMAGEKIT_PRIVATE_KEY,
    IMAGEKIT_PUBLIC_KEY: process.env.IMAGEKIT_PUBLIC_KEY,
    STORAGE_PROVIDER: process.env.STORAGE_PROVIDER,
    GCP_PROJECT_ID: process.env.GCP_PROJECT_ID,
    FIREBASE_PROJECT_ID: process.env.FIREBASE_PROJECT_ID,
    GCP_SA_KEY_B64: process.env.GCP_SA_KEY_B64,
    GCS_PUBLIC_BUCKET: process.env.GCS_PUBLIC_BUCKET,
    GCS_PRIVATE_BUCKET: process.env.GCS_PRIVATE_BUCKET,
    NEXT_PUBLIC_MEDIA_BASE_URL: process.env.NEXT_PUBLIC_MEDIA_BASE_URL,
    RESEND_API_KEY: process.env.RESEND_API_KEY,
    CRON_SECRET: process.env.CRON_SECRET,
    MEDIA_WORKER_SECRET: process.env.MEDIA_WORKER_SECRET,
    MEDIA_WORKER_URL: process.env.MEDIA_WORKER_URL,
    FIREBASE_PUSH_ENABLED: process.env.FIREBASE_PUSH_ENABLED,
    CASHFREE_ENV: process.env.CASHFREE_ENV,
    GCP_SECRETS_PROJECT: process.env.GCP_SECRETS_PROJECT,
    CASHFREE_SECRET_PREFIX: process.env.CASHFREE_SECRET_PREFIX,
    CASHFREE_CLIENT_ID: process.env.CASHFREE_CLIENT_ID,
    CASHFREE_SECRET: process.env.CASHFREE_SECRET,
    CASHFREE_CLIENT_ID_LIVE: process.env.CASHFREE_CLIENT_ID_LIVE,
    CASHFREE_SECRET_LIVE: process.env.CASHFREE_SECRET_LIVE,
    P4U_BILLING_NAME: process.env.P4U_BILLING_NAME,
    P4U_BILLING_ADDRESS: process.env.P4U_BILLING_ADDRESS,
    P4U_GSTIN: process.env.P4U_GSTIN,
    MONGODB_URI: process.env.MONGODB_URI,
    MONGODB_DB_NAME: process.env.MONGODB_DB_NAME,
    UPSTASH_REDIS_CACHE_ENABLED: process.env.UPSTASH_REDIS_CACHE_ENABLED,
    UPSTASH_REDIS_REST_TOKEN: process.env.UPSTASH_REDIS_REST_TOKEN,
    UPSTASH_REDIS_REST_URL: process.env.UPSTASH_REDIS_REST_URL,
    NEXT_PUBLIC_BASE_URL: process.env.NEXT_PUBLIC_BASE_URL,
    BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET,
    EMAIL_FROM_NAME: process.env.EMAIL_FROM_NAME,
    EMAIL_FROM_ADDRESS: process.env.EMAIL_FROM_ADDRESS,
    WHATSAPP_ACCESS_TOKEN: process.env.WHATSAPP_ACCESS_TOKEN,
    WHATSAPP_PHONE_NUMBER_ID: process.env.WHATSAPP_PHONE_NUMBER_ID,
    WHATSAPP_OTP_TEMPLATE_NAME: process.env.WHATSAPP_OTP_TEMPLATE_NAME,
    WHATSAPP_OTP_TEMPLATE_LANGUAGE: process.env.WHATSAPP_OTP_TEMPLATE_LANGUAGE,
    WHATSAPP_API_VERSION: process.env.WHATSAPP_API_VERSION,
    WABRIDGE_BASE_URL: process.env.WABRIDGE_BASE_URL,
    WABRIDGE_APP_KEY: process.env.WABRIDGE_APP_KEY,
    WABRIDGE_AUTH_KEY: process.env.WABRIDGE_AUTH_KEY,
    WABRIDGE_DEVICE_ID: process.env.WABRIDGE_DEVICE_ID,
    WABRIDGE_OTP_TEMPLATE: process.env.WABRIDGE_OTP_TEMPLATE,
    AUTH_REVIEW_PHONE_NUMBER: process.env.AUTH_REVIEW_PHONE_NUMBER,
    AUTH_REVIEW_OTP_CODE: process.env.AUTH_REVIEW_OTP_CODE,
  },
});

export const getEnvVariable = (key: string) => {
  const value = process.env[key];

  if (!value) {
    throw new Error(`Missing environment variable: ${key}`);
  }

  return value;
};
