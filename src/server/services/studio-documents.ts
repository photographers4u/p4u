import "server-only";

import { imageUploadTagNamespace } from "@/lib/imagekit";
import { collections } from "@/server/db";
import { BadRequestError, NotFoundError } from "@/server/db/helpers/errors";
import type { StudioProjectDocument } from "@/server/db/schema";
import {
  deleteProviderFile,
  uploadProviderImage,
} from "@/server/services/image-upload";
import { requireStudio } from "@/server/services/studio";

/** Quote files: PDF or image, kept small so clients open them fast. */
export const QUOTE_MAX_BYTES = 2 * 1024 * 1024;
export const QUOTE_MIME_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
] as const;

function kindFromUrl(url: string): StudioProjectDocument["kind"] {
  const path = url.split(/[?#]/)[0].toLowerCase();
  if (path.endsWith(".pdf")) return "pdf";
  if (/\.(jpe?g|png|webp|gif)$/.test(path)) return "image";
  return "link";
}

async function getOwnedProject(userId: string, projectId: string) {
  const studio = await requireStudio(userId);
  const project = await collections.studioProject.findOne(
    { _id: projectId, studioId: studio.id },
    { projection: { quoteDocument: 1 } },
  );
  if (!project) throw new NotFoundError("Project not found.");
  return { studio, project };
}

async function replaceQuoteDocument(
  studioId: string,
  projectId: string,
  previous: StudioProjectDocument | null | undefined,
  next: StudioProjectDocument | null,
) {
  await collections.studioProject.updateOne(
    { _id: projectId, studioId },
    { $set: { quoteDocument: next, updatedAt: new Date() } },
  );

  // The old upload is no longer referenced; clean it up (best effort).
  if (previous?.fileId && previous.fileId !== next?.fileId) {
    await deleteProviderFile(previous.fileId).catch((error) => {
      console.error("Failed to delete replaced quote document", {
        error,
        fileId: previous.fileId,
      });
    });
  }
}

/** Uploads a quote file and attaches it to the project. */
export async function uploadProjectQuote(
  userId: string,
  projectId: string,
  file: File,
) {
  if (!QUOTE_MIME_TYPES.includes(file.type as never)) {
    throw new BadRequestError("Please upload a PDF, JPG or PNG file.");
  }
  if (file.size > QUOTE_MAX_BYTES) {
    throw new BadRequestError("Please upload a file smaller than 2 MB.");
  }

  const { studio, project } = await getOwnedProject(userId, projectId);
  const uploaded = await uploadProviderImage({
    file,
    tags: [
      imageUploadTagNamespace,
      "studioDocument",
      "quote",
      `user:${userId}`,
      `project:${projectId}`,
    ],
    uploadKind: "studioDocument",
  });

  const document: StudioProjectDocument = {
    url: uploaded.url,
    fileName: file.name.slice(0, 200) || null,
    fileId: uploaded.fileId,
    kind: file.type === "application/pdf" ? "pdf" : "image",
    updatedAt: new Date(),
  };

  try {
    await replaceQuoteDocument(
      studio.id,
      projectId,
      project.quoteDocument,
      document,
    );
  } catch (error) {
    await deleteProviderFile(uploaded.fileId).catch(() => {});
    throw error;
  }

  return document;
}

/** Show/hide on the portal, and set (pasted link) or remove the document. */
export async function updateProjectQuote(
  userId: string,
  projectId: string,
  input: { visible?: boolean; url?: string | null },
) {
  const { studio, project } = await getOwnedProject(userId, projectId);

  if (input.visible !== undefined) {
    await collections.studioProject.updateOne(
      { _id: projectId, studioId: studio.id },
      { $set: { quoteVisible: input.visible, updatedAt: new Date() } },
    );
  }

  if (input.url !== undefined) {
    await replaceQuoteDocument(
      studio.id,
      projectId,
      project.quoteDocument,
      input.url
        ? {
            url: input.url,
            fileName: null,
            fileId: null,
            kind: kindFromUrl(input.url),
            updatedAt: new Date(),
          }
        : null,
    );
  }
}
