import { isUploadMimeType, MAX_UPLOAD_BYTES, newUploadItem } from "@/domain/upload-item";
import { afterResponse } from "@/lib/after-response";
import { sql } from "@/lib/db";
import { isAuthorized } from "@/lib/ingest-auth";
import { addItemFile, openBatchItem } from "@/lib/item-files";
import { readJson } from "@/lib/read-json";
import { storedFile } from "@/lib/uploads";
import { summarizeItem } from "@/summarize";

/**
 * Second call of a file share: the file is in Storage, register it as a Pending Item. Never deduplicated.
 * The file's type comes from what Storage actually holds, not from the caller. With a `batch` key the
 * file joins the Item the same share started, or starts one whose Summary waits for the `done` call.
 */
export async function POST(request: Request) {
  if (!isAuthorized(request)) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  const body = await readJson<{ path?: unknown; batch?: unknown }>(request);
  if (typeof body?.path !== "string" || !body.path) {
    return Response.json({ error: "missing path" }, { status: 400 });
  }
  const batch = typeof body.batch === "string" && body.batch.trim() ? body.batch.trim() : null;

  const file = await storedFile(body.path);
  if (!file) {
    return Response.json({ error: "file not found in storage" }, { status: 400 });
  }
  if (!isUploadMimeType(file.contentType)) {
    return Response.json({ error: `unsupported file type ${file.contentType}` }, { status: 400 });
  }
  // A Shortcut whose file variable came out empty PUTs zero bytes; such an Item could never be analysed.
  if (!file.size) {
    return Response.json({ error: "empty file" }, { status: 400 });
  }

  if (file.size > MAX_UPLOAD_BYTES) {
    return Response.json({ error: "file too large" }, { status: 400 });
  }

  const itemFile = { path: body.path, mime_type: file.contentType };
  const open = batch ? await openBatchItem(batch) : null;
  if (open) {
    await addItemFile(open, itemFile);
    return Response.json({ status: "added", id: open }, { status: 200 });
  }

  const [{ id }] = await sql<{ id: string }[]>`
    insert into items ${sql(newUploadItem(body.path, file.contentType, new Date(), batch))} returning id`;
  await addItemFile(id, itemFile);
  if (!batch) afterResponse(() => summarizeItem(id));
  return Response.json({ status: "created", id }, { status: 201 });
}
