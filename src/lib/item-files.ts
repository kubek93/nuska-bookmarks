import type { Item } from "@/domain/item";
import { sql } from "./db";

export type ItemFile = { path: string; mime_type: string };

/** How long after its first file a share's Item still takes the next files of the same batch. */
const BATCH_WINDOW_MINUTES = 15;

/** The files of an Upload, in the order they were registered. */
export async function listItemFiles(item: Pick<Item, "id" | "storage_path" | "mime_type">): Promise<ItemFile[]> {
  const files = await sql<ItemFile[]>`select path, mime_type from item_files where item_id = ${item.id} order by position`;
  if (files.length > 0) return files;
  // An Item written straight to the table (tests, or history before collections) has only its storage_path.
  return item.storage_path ? [{ path: item.storage_path, mime_type: item.mime_type ?? "" }] : [];
}

/** Appends a file to an Item's collection, after the ones already there. */
export async function addItemFile(itemId: string, file: ItemFile): Promise<void> {
  await sql`
    insert into item_files (item_id, position, path, mime_type)
    select ${itemId}, count(*), ${file.path}, ${file.mime_type} from item_files where item_id = ${itemId}`;
}

/** The Pending Item a share with this batch key started within the window, or null when there is none. */
export async function openBatchItem(batch: string): Promise<string | null> {
  const since = new Date(Date.now() - BATCH_WINDOW_MINUTES * 60 * 1000).toISOString();
  const [item] = await sql<{ id: string }[]>`
    select id from items
    where batch = ${batch} and source = 'upload' and status = 'pending' and saved_at >= ${since}
    order by saved_at desc limit 1`;
  return item?.id ?? null;
}
