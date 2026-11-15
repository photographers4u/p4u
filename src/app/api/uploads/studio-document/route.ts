import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { mapError } from "@/server/api/lib/route-helpers";
import { auth } from "@/server/auth";
import { ImageUploadProviderError } from "@/server/services/image-upload";
import { uploadProjectQuote } from "@/server/services/studio-documents";

export const runtime = "nodejs";

/** Multipart upload of a project document (currently: the quote). */
export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });

  if (!session?.user) {
    return NextResponse.json(
      { message: "Please sign in to upload files." },
      { status: 401 },
    );
  }

  const formData = await request.formData();
  const file = formData.get("file");
  const projectId = formData.get("projectId");
  const purpose = formData.get("purpose");

  if (!(file instanceof File)) {
    return NextResponse.json(
      { message: "Please choose a file to upload." },
      { status: 400 },
    );
  }
  if (typeof projectId !== "string" || !projectId || purpose !== "quote") {
    return NextResponse.json(
      { message: "That upload target isn't allowed." },
      { status: 400 },
    );
  }

  try {
    const document = await uploadProjectQuote(session.user.id, projectId, file);
    return NextResponse.json({ document });
  } catch (error) {
    if (error instanceof ImageUploadProviderError) {
      return NextResponse.json(
        { message: error.message },
        { status: error.status },
      );
    }
    const [status, message] = mapError(error);
    return NextResponse.json({ message }, { status });
  }
}
