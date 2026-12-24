import { MongoMemoryServer } from "mongodb-memory-server";
import { afterAll } from "vitest";

/**
 * Every test file runs against its own throwaway in-memory MongoDB. The env
 * is set here, before any app module is imported, so `@/server/db` and
 * `@/lib/env` never see a real database or real keys.
 */
const mongo = await MongoMemoryServer.create({
  // Matches the `mongo:8` image in docker-compose.yml.
  binary: { version: "8.0.4" },
});

Object.assign(process.env, {
  MONGODB_URI: mongo.getUri(),
  MONGODB_DB_NAME: "p4u_test",
  BETTER_AUTH_SECRET: "test-secret",
  RESEND_API_KEY: "re_test",
  EMAIL_FROM_NAME: "P4U Test",
  EMAIL_FROM_ADDRESS: "test@example.com",
  NEXT_PUBLIC_BASE_URL: "http://localhost:3000",
  // Push code paths run; tests swap `pushTransport` so nothing reaches FCM.
  FIREBASE_PUSH_ENABLED: "true",
  FIREBASE_PROJECT_ID: "p4u-test",
  UPSTASH_REDIS_CACHE_ENABLED: "false",
});
for (const key of [
  "GCP_SA_KEY_B64",
  "UPSTASH_REDIS_REST_URL",
  "UPSTASH_REDIS_REST_TOKEN",
]) {
  delete process.env[key];
}

afterAll(async () => {
  const { client } = await import("@/server/db");
  await client.close();
  await mongo.stop();
});
