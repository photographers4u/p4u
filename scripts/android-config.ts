/**
 * Keeps the Android Firebase config (google-services.json) in the private
 * GCS bucket instead of git.
 *   pnpm tsx scripts/android-config.ts push   # upload the local file
 *   pnpm tsx scripts/android-config.ts pull   # download it before a build
 */
import "dotenv/config";
import { Storage } from "@google-cloud/storage";

const LOCAL = "mobile/studio/android/app/google-services.json";
const OBJECT = "config/android/google-services.json";

const bucketName = process.env.GCS_PRIVATE_BUCKET;
const key = process.env.GCP_SA_KEY_B64;
if (!bucketName || !key)
  throw new Error("GCS_PRIVATE_BUCKET and GCP_SA_KEY_B64 are required");
const credentials = JSON.parse(Buffer.from(key, "base64").toString("utf8"));
const bucket = new Storage({
  projectId: process.env.GCP_PROJECT_ID ?? credentials.project_id,
  credentials: {
    client_email: credentials.client_email,
    private_key: credentials.private_key,
  },
}).bucket(bucketName);

async function main() {
  const mode = process.argv[2];
  if (mode === "push") {
    await bucket.upload(LOCAL, {
      destination: OBJECT,
      contentType: "application/json",
    });
    console.log(`Uploaded ${LOCAL} to gs://${bucketName}/${OBJECT}`);
  } else if (mode === "pull") {
    await bucket.file(OBJECT).download({ destination: LOCAL });
    console.log(`Downloaded gs://${bucketName}/${OBJECT} to ${LOCAL}`);
  } else {
    console.error("Usage: android-config.ts push|pull");
    process.exit(1);
  }
}

void main();
