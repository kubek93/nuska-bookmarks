import { analyze } from "@/analyzer";
import type { Item, Source } from "@/domain/item";
import { sql } from "@/lib/db";
import { readInstagram } from "@/readers/instagram";
import type { Reader } from "@/readers/types";
import { readUpload } from "@/readers/upload";
import { readWeb, readYouTubeSource } from "@/readers/web";
import { readX } from "@/readers/x";

const READERS: Record<Source, Reader> = {
  x: readX,
  instagram: readInstagram,
  youtube: readYouTubeSource,
  facebook: readWeb,
  allegro: readWeb,
  amazon: readWeb,
  web: readWeb,
  upload: readUpload,
};

async function loadItem(id: string): Promise<Item> {
  const [item] = await sql<Item[]>`select * from items where id = ${id}`;
  if (!item) throw new Error(`No Item ${id}`);
  return item;
}

/**
 * Takes the Item for one attempt: counts it in `attempts` and puts the Item back to Pending. The compare on
 * the previous count makes two concurrent runs (a doubled cron invocation) agree on who has it.
 */
async function claimAttempt(item: Item): Promise<boolean> {
  const claimed = await sql`
    update items set status = 'pending', attempts = attempts + 1
    where id = ${item.id} and attempts = ${item.attempts} and status <> 'done'`;
  return claimed.count === 1;
}

async function updateItem(id: string, patch: Partial<Item>) {
  await sql`update items set ${sql(patch)} where id = ${id}`;
}

/**
 * Reads the Item from its Source and writes its Summary, so the Item is done. `attempts` counts every attempt
 * started, so an attempt cut short (a timed-out invocation) still counts; on failure the Item becomes Failed
 * with the error text, and the daily retry stops after three attempts in total.
 */
export async function summarizeItem(id: string): Promise<void> {
  const item = await loadItem(id);
  if (!(await claimAttempt(item))) return;

  try {
    const summary = await analyze(await READERS[item.source](item));
    await updateItem(id, { status: "done", error: null, ...summary });
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause);
    await updateItem(id, { status: "failed", error: message });
  }
}
