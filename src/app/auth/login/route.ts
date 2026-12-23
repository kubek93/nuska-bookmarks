import type { NextRequest } from "next/server";
import { secretsEqual } from "@/lib/bearer";
import { env } from "@/lib/env";
import { redirectTo } from "@/panel/auth";
import { forgetFailures, isBlocked, recordFailure } from "@/panel/login-limit";
import { isOwnerEmail, loginPath } from "@/panel/owner";
import { createSession, SESSION_COOKIE, sessionCookieOptions } from "@/panel/session";

/** Email and password sign-in for the one account there is: OWNER_EMAIL with OWNER_PASSWORD. */
export async function POST(request: NextRequest) {
  // Railway's edge puts the visitor's address here.
  const address = request.headers.get("x-real-ip") ?? "unknown";
  if (isBlocked(address)) return redirectTo(loginPath("wait"));

  const form = await request.formData();
  const emailMatches = isOwnerEmail(String(form.get("email") ?? ""), env.ownerEmail);
  const passwordMatches = secretsEqual(String(form.get("password") ?? ""), env.ownerPassword);
  if (!emailMatches || !passwordMatches) {
    recordFailure(address);
    return redirectTo(loginPath("error"));
  }

  forgetFailures(address);
  const response = redirectTo("/panel");
  response.cookies.set(SESSION_COOKIE, createSession(env.ownerEmail), sessionCookieOptions);
  return response;
}
