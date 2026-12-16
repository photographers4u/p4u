import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod";

export const env = createEnv({
  server: {
    NODE_ENV: z.enum(["development", "production", "test"]),
    BETTER_AUTH_SECRET: z.string().min(1),
    IMAGEKIT_PRIVATE_KEY: z.string().min(1).optional(),
    IMAGEKIT_PUBLIC_KEY: z.string().min(1).optional(),
    RESEND_API_KEY: z.string().min(1),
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
  },
  runtimeEnv: {
    NODE_ENV: process.env.NODE_ENV,
    IMAGEKIT_PRIVATE_KEY: process.env.IMAGEKIT_PRIVATE_KEY,
    IMAGEKIT_PUBLIC_KEY: process.env.IMAGEKIT_PUBLIC_KEY,
    RESEND_API_KEY: process.env.RESEND_API_KEY,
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
