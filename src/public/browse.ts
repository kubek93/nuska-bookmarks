import { isCategory, type Category } from "@/domain/category";
import { isSource, type Item, type Source } from "@/domain/item";
import { isVideoMimeType } from "@/domain/upload-item";
import { sql } from "@/lib/db";
import { listItemFiles } from "@/lib/item-files";
import { signedUploadUrl } from "@/lib/uploads";

/** What anyone may see: only Items whose Summary exists, and only the fields the page shows. */
export type PublicItem = Pick<Item, "id" | "source" | "url" | "title" | "description" | "recap" | "category" | "digest_day" | "saved_at">;

export type BrowseFilters = { category?: Category; source?: Source };

export function parseBrowseFilters(params: Record<string, string | string[] | undefined>): BrowseFilters {
  const single = (key: string) => (Array.isArray(params[key]) ? params[key][0] : params[key]);
  const category = single("category");
  const source = single("source");
  return { category: isCategory(category) ? category : undefined, source: isSource(source) ? source : undefined };
}

/** Every done Item, newest Digest Day first, newest save first within a day. */
export async function listPublicItems(): Promise<PublicItem[]> {
  return sql<PublicItem[]>`
    select id, source, url, title, description, recap, category, digest_day, saved_at
    from items where status = 'done'
    order by digest_day desc, saved_at desc`;
}

export type PublicMedia = { url: string; video: boolean };

/** One done Item for its public page, with signed URLs to its files when it is an Upload. Null otherwise. */
export async function loadPublicItem(id: string): Promise<{ item: PublicItem; media?: PublicMedia[] } | null> {
  const [row] = await sql<(PublicItem & Pick<Item, "storage_path" | "mime_type">)[]>`
    select id, source, url, title, description, recap, category, digest_day, saved_at, storage_path, mime_type
    from items where id = ${id} and status = 'done'`;
  if (!row) return null;
  const { storage_path, mime_type, ...item } = row;
  if (item.source === "upload" && storage_path) {
    const files = await listItemFiles({ id: item.id, storage_path, mime_type });
    const media = await Promise.all(
      files.map(async (file) => ({ url: await signedUploadUrl(file.path), video: isVideoMimeType(file.mime_type) })),
    );
    return { item, media };
  }
  return { item };
}

export function applyFilters(items: PublicItem[], filters: BrowseFilters): PublicItem[] {
  return items.filter(
    (item) => (!filters.category || item.category === filters.category) && (!filters.source || item.source === filters.source),
  );
}


/** Items in sections, one per Digest Day, in the order the Items came. */
export function groupByDigestDay<T extends { digest_day: string }>(items: T[]): { digestDay: string; items: T[] }[] {
  const sections: { digestDay: string; items: T[] }[] = [];
  for (const item of items) {
    const last = sections[sections.length - 1];
    if (last && last.digestDay === item.digest_day) last.items.push(item);
    else sections.push({ digestDay: item.digest_day, items: [item] });
  }
  return sections;
}

/** How many Items fall under each value of `key`. */
export function countBy<T, K extends string>(items: T[], key: (item: T) => K | null): Map<K, number> {
  const counts = new Map<K, number>();
  for (const item of items) {
    const value = key(item);
    if (value !== null) counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return counts;
}
