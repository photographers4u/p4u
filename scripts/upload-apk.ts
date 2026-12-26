/**
 * Uploads the signed release APK to the public bucket and prints its link.
 *   pnpm tsx scripts/upload-apk.ts
 * Writes apps/android/p4u-studio-<version>.apk and p4u-studio-latest.apk.
 */
import "dotenv/config";
import { readFileSync } from "node:fs";
import { Storage } from "@google-cloud/storage";

const APK = "mobile/studio/build/app/outputs/flutter-apk/app-release.apk";

async function main() {
  const bucketName = process.env.GCS_PUBLIC_BUCKET;
  const key = process.env.GCP_SA_KEY_B64;
  if (!bucketName || !key) {
    throw new Error("GCS_PUBLIC_BUCKET and GCP_SA_KEY_B64 are required");
  }
  const credentials = JSON.parse(Buffer.from(key, "base64").toString("utf8"));
  const bucket = new Storage({
    projectId: process.env.GCP_PROJECT_ID ?? credentials.project_id,
    credentials: {
      client_email: credentials.client_email,
      private_key: credentials.private_key,
    },
  }).bucket(bucketName);

  const version = /^version:\s*(\S+)/m
    .exec(readFileSync("mobile/studio/pubspec.yaml", "utf8"))?.[1]
    ?.replace("+", "-");
  if (!version) throw new Error("No version in mobile/studio/pubspec.yaml");

  for (const name of [`p4u-studio-${version}.apk`, "p4u-studio-latest.apk"]) {
    const destination = `apps/android/${name}`;
    await bucket.upload(APK, {
      destination,
      contentType: "application/vnd.android.package-archive",
      metadata: {
        contentDisposition: `attachment; filename="${name}"`,
        // The "latest" link must not be served stale after a new upload.
        cacheControl: name.includes("latest")
          ? "no-cache"
          : "public, max-age=86400",
      },
    });
    console.log(`https://storage.googleapis.com/${bucketName}/${destination}`);
  }
}

void main();
