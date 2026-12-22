import type { Item } from "@/domain/item";
import { newLinkItem } from "@/domain/link-item";
import { sql } from "@/lib/db";

export async function clearItems() {
  await sql`delete from items`;
}

export async function allItems(): Promise<Item[]> {
  return sql<Item[]>`select * from items order by saved_at`;
}

export async function getItem(id: string): Promise<Item> {
  const [item] = await sql<Item[]>`select * from items where id = ${id}`;
  if (!item) throw new Error(`No Item ${id}`);
  return item;
}

/** Writes a row straight to the table and returns its id. */
export async function insertItem(row: Partial<Item>): Promise<string> {
  const [{ id }] = await sql<{ id: string }[]>`insert into items ${sql(row)} returning id`;
  return id;
}

/** A Pending link Item written straight to the table, for tests that exercise the job rather than ingest. */
export async function insertPendingLink(url: string): Promise<string> {
  return insertLinkItem(url);
}

/** A link Item in any state, for tests that start from history (Failed, stuck Pending, done). */
export async function insertLinkItem(url: string, overrides: Partial<Item> = {}): Promise<string> {
  return insertItem({ ...newLinkItem(url, overrides.saved_at ? new Date(overrides.saved_at) : undefined), ...overrides });
}

/** Resolves once every Item has left Pending, so a Summary still being written cannot leak into the next test. */
export async function waitUntilSummarized(timeoutMs = 10_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const items = await allItems();
    if (items.every((item) => item.status !== "pending")) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error("Items still pending after timeout");
}
