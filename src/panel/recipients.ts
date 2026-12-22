import { isEmail, normalizeEmail, type Recipient } from "@/domain/recipient";
import { isUniqueViolation, sql } from "@/lib/db";

export const ADD_OUTCOMES = ["added", "malformed", "duplicate"] as const;
export type AddOutcome = (typeof ADD_OUTCOMES)[number];

export function isAddOutcome(value: unknown): value is AddOutcome {
  return (ADD_OUTCOMES as readonly unknown[]).includes(value);
}

/** Every Recipient, in the order they were added. */
export async function listRecipients(): Promise<Recipient[]> {
  return sql<Recipient[]>`select * from recipients order by created_at`;
}

/** Adds an address; says why when it cannot. The next Digest goes to it. */
export async function addRecipient(input: string): Promise<AddOutcome> {
  const email = normalizeEmail(input);
  if (!isEmail(email)) return "malformed";
  try {
    await sql`insert into recipients (email) values (${email})`;
    return "added";
  } catch (error) {
    if (isUniqueViolation(error)) return "duplicate";
    throw error;
  }
}

/** Removes an address; false when there was no such Recipient. */
export async function removeRecipient(id: string): Promise<boolean> {
  return (await sql`delete from recipients where id = ${id}`).count === 1;
}
