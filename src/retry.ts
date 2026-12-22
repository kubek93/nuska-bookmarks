import { sql } from "@/lib/db";
import { summarizeItem } from "@/summarize";

/** After this many attempts in total an Item stays Failed for good. */
const MAX_ATTEMPTS = 3;
/** A Pending Item older than this has lost its background task (a crashed or timed-out invocation). */
const STUCK_AFTER_MS = 60 * 60 * 1000;
/** Stop taking new Items when this much of the invocation's time is used; the rest waits for tomorrow. */
const TIME_BUDGET_MS = 240 * 1000;

/** How many Items a batch asked for by the Owner reads at once. */
const BATCH_CONCURRENCY = 3;

/**
 * Re-runs the Summary for every Failed Item with attempts left and every Item stuck Pending with attempts
 * left. Each run picks up whatever still qualifies, oldest first, one Item at a time, within a time budget.
 */
export async function retryStuckItems(now = new Date()): Promise<{ retried: string[] }> {
  const stuckBefore = new Date(now.getTime() - STUCK_AFTER_MS).toISOString();
  const items = await sql<{ id: string }[]>`
    select id from items
    where attempts < ${MAX_ATTEMPTS} and (status = 'failed' or (status = 'pending' and saved_at < ${stuckBefore}))
    order by saved_at`;

  const deadline = Date.now() + TIME_BUDGET_MS;
  const retried: string[] = [];
  for (const { id } of items) {
    if (Date.now() > deadline) break;
    await summarizeItem(id);
    retried.push(id);
  }
  return { retried };
}

/**
 * Puts every Failed Item back to Pending on the Owner's request, whatever its attempt count, and returns
 * their ids, oldest first. Attempts start again from zero, so the daily retry picks up whatever a restart
 * cuts short. Only the state changes: an Item keeps the `saved_at` and Digest Day it was saved with.
 */
export async function reopenFailedItems(): Promise<string[]> {
  const items = await sql<{ id: string }[]>`
    with reopened as (
      update items set status = 'pending', error = null, attempts = 0 where status = 'failed' returning id, saved_at
    )
    select id from reopened order by saved_at`;
  return items.map(({ id }) => id);
}

/** Writes the Summaries of these Items, a few at a time. One Item's trouble does not stop the others. */
export async function summarizeItems(ids: string[]): Promise<void> {
  const queue = [...ids];
  const worker = async () => {
    for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
      try {
        await summarizeItem(id);
      } catch (error) {
        console.error("Summary failed for Item", id, error);
      }
    }
  };
  await Promise.all(Array.from({ length: BATCH_CONCURRENCY }, worker));
}
