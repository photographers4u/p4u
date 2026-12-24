import "server-only";

import { customAlphabet } from "nanoid";
import sharp from "sharp";
import { env } from "@/lib/env";
import {
  createImageUploadFileName,
  getImageUploadPrivateKey,
  type ImageUploadKind,
  imageUploadKinds,
} from "@/lib/imagekit";
import {
  MEDIA_VARIANT_WIDTH,
  publicMediaUrl,
  variantKey,
} from "@/lib/media-url";
import { deleteObjects, putObject } from "@/server/storage/gcs";

const uploadEndpoint = "https://upload.imagekit.io/api/v1/files/upload";
const fileManagementEndpoint = "https://api.imagekit.io/v1/files";

export class ImageUploadProviderError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ImageUploadProviderError";
    this.status = status;
  }
}

type UploadProviderImageInput = {
  file: File;
  tags: string[];
  uploadKind: ImageUploadKind;
};

function getProviderAuthorizationHeader() {
  let privateKey: string;

  try {
    privateKey = getImageUploadPrivateKey();
  } catch {
    throw new ImageUploadProviderError(
      "Image uploads are not configured yet.",
      503,
    );
  }

  return `Basic ${Buffer.from(`${privateKey}:`).toString("base64")}`;
}

function getProviderErrorMessage(payload: unknown) {
  if (
    payload &&
    typeof payload === "object" &&
    "message" in payload &&
    typeof payload.message === "string"
  ) {
    return payload.message;
  }

  return "Couldn't upload the image right now.";
}

/** File ids of objects stored in our GCS bucket ("gcs:<key>"). */
const GCS_FILE_ID_PREFIX = "gcs:";
const uniqueSuffix = customAlphabet("0123456789abcdefghijklmnopqrstuvwxyz", 10);

/** Kinds shown as photos, which also get a 640px copy for previews. */
const KINDS_WITH_VARIANT = new Set<ImageUploadKind>([
  "photographerAvatar",
  "photographerPortfolio",
  "studioCover",
]);

export function gcsFileId(key: string) {
  return `${GCS_FILE_ID_PREFIX}${key}`;
}

/** Stores an original (and its 640px copy) in the public bucket. */
export async function storePublicImage(
  body: Buffer,
  {
    key,
    contentType,
    withVariant,
  }: { key: string; contentType: string; withVariant: boolean },
) {
  await putObject("public", key, body, contentType);

  if (withVariant) {
    try {
      const preview = await sharp(body, { failOn: "none" })
        .rotate()
        .resize({ width: MEDIA_VARIANT_WIDTH, withoutEnlargement: true })
        .jpeg({ quality: 78, mozjpeg: true })
        .toBuffer();
      await putObject("public", variantKey(key), preview, "image/jpeg");
    } catch (error) {
      // Previews fall back to the original; never fail the upload for this.
      console.error("[image-upload] preview copy failed", key, error);
    }
  }

  return { fileId: gcsFileId(key), url: publicMediaUrl(key) };
}

async function uploadToGcs({ file, uploadKind }: UploadProviderImageInput) {
  const folder = imageUploadKinds[uploadKind].folder.replace(/^\/+/, "");
  const name = createImageUploadFileName(uploadKind, file.name).replace(
    /(\.[^.]*)?$/,
    (extension) => `-${uniqueSuffix()}${extension.toLowerCase()}`,
  );
  const key = `${folder}/${name}`;

  try {
    return await storePublicImage(Buffer.from(await file.arrayBuffer()), {
      key,
      contentType: file.type || "application/octet-stream",
      withVariant: KINDS_WITH_VARIANT.has(uploadKind),
    });
  } catch (error) {
    console.error("[image-upload] GCS upload failed", error);
    throw new ImageUploadProviderError(
      "Couldn't upload the image right now.",
      502,
    );
  }
}

export async function uploadProviderImage(input: UploadProviderImageInput) {
  if (env.STORAGE_PROVIDER === "gcs") return uploadToGcs(input);
  return uploadToImageKit(input);
}

async function uploadToImageKit({
  file,
  tags,
  uploadKind,
}: UploadProviderImageInput) {
  const providerFormData = new FormData();
  providerFormData.set("file", file, file.name);
  providerFormData.set(
    "fileName",
    createImageUploadFileName(uploadKind, file.name),
  );
  providerFormData.set("folder", imageUploadKinds[uploadKind].folder);
  providerFormData.set("tags", tags.join(","));
  providerFormData.set("useUniqueFileName", "true");

  const response = await fetch(uploadEndpoint, {
    method: "POST",
    headers: {
      Authorization: getProviderAuthorizationHeader(),
    },
    body: providerFormData,
    cache: "no-store",
  });
  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    throw new ImageUploadProviderError(
      getProviderErrorMessage(payload),
      response.status >= 500 ? 502 : response.status,
    );
  }

  if (
    !payload ||
    typeof payload !== "object" ||
    !("fileId" in payload) ||
    typeof payload.fileId !== "string" ||
    payload.fileId.length === 0 ||
    !("url" in payload) ||
    typeof payload.url !== "string" ||
    payload.url.length === 0
  ) {
    throw new ImageUploadProviderError(
      "Upload finished, but we couldn't save the image.",
      502,
    );
  }

  return {
    fileId: payload.fileId,
    url: payload.url,
  };
}

export async function deleteProviderFile(fileId: string) {
  if (fileId.startsWith(GCS_FILE_ID_PREFIX)) {
    const key = fileId.slice(GCS_FILE_ID_PREFIX.length);
    try {
      await deleteObjects("public", [key, variantKey(key)]);
    } catch (error) {
      console.error("[image-upload] GCS delete failed", error);
      throw new ImageUploadProviderError(
        "Couldn't delete the file right now.",
        502,
      );
    }
    return;
  }

  const response = await fetch(
    `${fileManagementEndpoint}/${encodeURIComponent(fileId)}`,
    {
      method: "DELETE",
      headers: {
        Authorization: getProviderAuthorizationHeader(),
      },
      cache: "no-store",
    },
  );

  if (response.ok || response.status === 404) {
    return;
  }

  const payload = await response.json().catch(() => null);

  throw new ImageUploadProviderError(
    getProviderErrorMessage(payload),
    response.status >= 500 ? 502 : response.status,
  );
}
