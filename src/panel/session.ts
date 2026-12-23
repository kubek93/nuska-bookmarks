import { createHmac } from "node:crypto";
import { secretsEqual } from "@/lib/bearer";
import { env } from "@/lib/env";
import { isOwnerEmail } from "./owner";

export const SESSION_COOKIE = "session";

const DAY_MS = 24 * 60 * 60 * 1000;
const LASTS_MS = 30 * DAY_MS;
/** A session in use is written anew once a day, so it only ends after 30 days without a visit. */
const RENEW_AFTER_MS = DAY_MS;

/** The password is part of the key, so changing it ends every session. */
function signature(payload: string): string {
  return createHmac("sha256", `${env.sessionSecret}:${env.ownerPassword}`).update(payload).digest("base64url");
}

/** The cookie value of a session started at `now`: who and since when, signed. Nothing is stored. */
export function createSession(email: string, now = new Date()): string {
  const payload = Buffer.from(JSON.stringify({ email, at: now.getTime() })).toString("base64url");
  return `${payload}.${signature(payload)}`;
}

export type Session = { email: string; renew: boolean };

/** The Owner's session behind a cookie value, or null when it is missing, forged, expired or someone else's. */
export function readSession(value: string | undefined, now = new Date()): Session | null {
  const [payload, signed, ...rest] = (value ?? "").split(".");
  if (!payload || !signed || rest.length > 0 || !secretsEqual(signed, signature(payload))) return null;
  const { email, at } = JSON.parse(Buffer.from(payload, "base64url").toString()) as { email: string; at: number };
  const age = now.getTime() - at;
  if (age > LASTS_MS || !isOwnerEmail(email, env.ownerEmail)) return null;
  return { email, renew: age > RENEW_AFTER_MS };
}

export const sessionCookieOptions = {
  httpOnly: true,
  secure: env.panelUrl.startsWith("https:"),
  sameSite: "lax" as const,
  path: "/",
  maxAge: LASTS_MS / 1000,
};
