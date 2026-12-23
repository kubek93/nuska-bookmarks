import { isUploadMimeType, uploadPathFor } from "@/domain/upload-item";
import { isAuthorized } from "@/lib/ingest-auth";
import { readJson } from "@/lib/read-json";
import { signedPutUrl } from "@/lib/uploads";

/**
 * First call of a file share: hands the Shortcut a signed URL to PUT the file straight into Storage,
 * so the bytes never pass through the app (ADR 0004). The Item is registered in a second call.
 */
export async function POST(request: Request) {
  if (!isAuthorized(request)) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  const body = await readJson<{ filename?: unknown; mimeType?: unknown }>(request);
  if (typeof body?.filename !== "string" || !body.filename.trim()) {
    return Response.json({ error: "missing filename" }, { status: 400 });
  }
  if (!isUploadMimeType(body.mimeType)) {
    return Response.json({ error: "unsupported mimeType" }, { status: 400 });
  }

  const path = uploadPathFor(body.filename);
  return Response.json({ uploadUrl: await signedPutUrl(path), path });
}
