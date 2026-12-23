import { digestDayEndedBefore } from "@/domain/digest-day";
import type { Item } from "@/domain/item";
import { env } from "@/lib/env";
import { isUniqueViolation, sql } from "@/lib/db";
import { renderDigest } from "./render";

const RESEND_API = "https://api.resend.com/emails";

export type DigestResult =
  | { status: "sent"; digestDay: string; items: number; recipients: number; emails: number }
  | { status: "already-sent"; digestDay: string };

/** Takes one Recipient's copy for this Digest Day. False when it was already taken (sent, or being sent). */
async function claimSend(digestDay: string, email: string): Promise<boolean> {
  try {
    await sql`insert into digest_sends (digest_day, email) values (${digestDay}, ${email})`;
    return true;
  } catch (error) {
    if (isUniqueViolation(error)) return false;
    throw error;
  }
}

async function releaseSend(digestDay: string, email: string): Promise<void> {
  await sql`delete from digest_sends where digest_day = ${digestDay} and email = ${email}`;
}

async function sendEmail(to: string, subject: string, html: string): Promise<void> {
  const res = await fetch(RESEND_API, {
    method: "POST",
    headers: { authorization: `Bearer ${env.resendApiKey}`, "content-type": "application/json" },
    body: JSON.stringify({ from: env.digestFrom, to: [to], subject, html }),
  });
  if (!res.ok) throw new Error(`Resend ${res.status}: ${(await res.text()).slice(0, 300)}`);
}

/**
 * Sends the Digest for the Digest Day that ended this morning to every Recipient, each exactly once.
 * Items are taken as they are at send time. Safe to run again after a partial failure or as a doubled
 * cron invocation: only Recipients without a recorded copy get one, and the day is marked sent when all have.
 */
export async function sendDigest(now = new Date()): Promise<DigestResult> {
  const digestDay = digestDayEndedBefore(now);

  const [digest] = await sql<{ sent_at: string | null }[]>`select sent_at from digests where digest_day = ${digestDay}`;
  if (digest?.sent_at) return { status: "already-sent", digestDay };
  await sql`insert into digests (digest_day) values (${digestDay}) on conflict do nothing`;

  const [items, recipients] = await Promise.all([
    sql<Item[]>`select * from items where digest_day = ${digestDay} order by saved_at`,
    sql<{ email: string }[]>`select email from recipients order by created_at`,
  ]);

  const { subject, html } = renderDigest(digestDay, items, env.panelUrl);
  let emails = 0;
  for (const { email } of recipients) {
    if (!(await claimSend(digestDay, email))) continue;
    try {
      await sendEmail(email, subject, html);
      emails += 1;
    } catch (cause) {
      await releaseSend(digestDay, email);
      throw cause;
    }
  }

  await sql`
    update digests set sent_at = ${now.toISOString()}, item_count = ${items.length}, recipient_count = ${recipients.length}
    where digest_day = ${digestDay}`;
  return { status: "sent", digestDay, items: items.length, recipients: recipients.length, emails };
}
