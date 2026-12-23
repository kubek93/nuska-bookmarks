import { newLinkItem } from "@/domain/link-item";
import { firstUrl } from "@/domain/url";
import { afterResponse } from "@/lib/after-response";
import { sql } from "@/lib/db";
import { isAuthorized } from "@/lib/ingest-auth";
import { readJson } from "@/lib/read-json";
import { summarizeItem } from "@/summarize";

export async function POST(request: Request) {
  if (!isAuthorized(request)) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  const body = await readJson<{ url?: unknown }>(request);
  const url = firstUrl(body?.url);
  if (url === null) {
    console.warn("ingest/link refused: no url in", describeBody(body, request));
    return Response.json({ error: "missing url" }, { status: 400 });
  }
  let row: ReturnType<typeof newLinkItem>;
  try {
    row = newLinkItem(url);
  } catch {
    console.warn("ingest/link refused: invalid url in", describeBody(body, request));
    return Response.json({ error: "invalid url" }, { status: 400 });
  }

  const [created] = await sql<{ id: string }[]>`
    insert into items ${sql(row)} on conflict (normalized_url) do nothing returning id`;
  if (created) {
    afterResponse(() => summarizeItem(created.id));
    return Response.json({ status: "created", id: created.id }, { status: 201 });
  }

  const [existing] = await sql<{ id: string }[]>`select id from items where normalized_url = ${row.normalized_url}`;
  return Response.json({ status: "duplicate", id: existing.id }, { status: 200 });
}

/** What a refused request carried, for the runtime log: the Shortcut shows "Zapisano" whatever the answer. */
function describeBody(body: unknown, request: Request): string {
  const json = body === null ? "not JSON" : JSON.stringify(body).slice(0, 300);
  return `${json} (content-type: ${request.headers.get("content-type") ?? "none"})`;
}
