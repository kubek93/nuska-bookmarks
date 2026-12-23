import { isCategory, type Category } from "@/domain/category";
import { isDigestDay } from "@/domain/digest-day";
import { isSource, type Item, type Source } from "@/domain/item";
import { isVideoMimeType } from "@/domain/upload-item";
import { sql } from "@/lib/db";
import { listItemFiles } from "@/lib/item-files";
import { deleteFiles, signedUploadUrl } from "@/lib/uploads";

/** What the Item list can be narrowed to. Dates are Digest Days (YYYY-MM-DD), inclusive. */
export type ItemFilters = { category?: Category; source?: Source; from?: string; to?: string };

/** Filters out of the page's query string; anything malformed is ignored rather than refused. */
export function parseFilters(params: Record<string, string | string[] | undefined>): ItemFilters {
  const single = (key: string) => (Array.isArray(params[key]) ? params[key][0] : params[key]);
  const category = single("category");
  const source = single("source");
  const from = single("from");
  const to = single("to");
  return {
    category: isCategory(category) ? category : undefined,
    source: isSource(source) ? source : undefined,
    from: isDigestDay(from) ? from : undefined,
    to: isDigestDay(to) ? to : undefined,
  };
}

/** Every Item matching the filters, newest first. */
export async function listItems({ category, source, from, to }: ItemFilters): Promise<Item[]> {
  return sql<Item[]>`
    select * from items
    where true
      ${category ? sql`and category = ${category}` : sql``}
      ${source ? sql`and source = ${source}` : sql``}
      ${from ? sql`and digest_day >= ${from}` : sql``}
      ${to ? sql`and digest_day <= ${to}` : sql``}
    order by saved_at desc`;
}

/** How many Items are Failed, whatever the list is narrowed to. */
export async function countFailedItems(): Promise<number> {
  const [{ count }] = await sql<{ count: number }[]>`select count(*)::int as count from items where status = 'failed'`;
  return count;
}

export async function loadItem(id: string): Promise<Item | null> {
  const [item] = await sql<Item[]>`select * from items where id = ${id}`;
  return item ?? null;
}

export type Media = { kind: "image" | "video"; url: string };

/** For an Upload: short-lived signed URLs to show its files in the Panel. Empty for link Items. */
export async function mediaFor(item: Item): Promise<Media[]> {
  if (item.source !== "upload" || !item.storage_path) return [];
  const files = await listItemFiles(item);
  return Promise.all(
    files.map(async (file) => ({ kind: isVideoMimeType(file.mime_type) ? ("video" as const) : ("image" as const), url: await signedUploadUrl(file.path) })),
  );
}

/** The Owner overrides the model's pick. False when there is no such Item. */
export async function changeCategory(id: string, category: Category): Promise<boolean> {
  return (await sql`update items set category = ${category} where id = ${id}`).count === 1;
}

/**
 * Puts the Item back to Pending so the Summary can be written again on the Owner's request.
 * A done Item is otherwise never re-summarised, and the daily retry stops after three attempts.
 */
export async function reopenItem(id: string): Promise<void> {
  await sql`update items set status = 'pending', error = null where id = ${id}`;
}

/** Removes the Item for good, together with its files when it is an Upload. */
export async function deleteItem(item: Item): Promise<void> {
  if (item.source === "upload") await deleteFiles((await listItemFiles(item)).map((file) => file.path));
  await sql`delete from items where id = ${item.id}`;
}
