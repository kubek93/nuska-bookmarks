import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { NextResponse, type NextRequest } from "next/server";
import { env } from "@/lib/env";
import { loginPath } from "./owner";
import { readSession, SESSION_COOKIE } from "./session";

/** For Route Handlers: a redirect to a path of the Panel, by its public address. */
export function redirectTo(path: string): NextResponse {
  return NextResponse.redirect(new URL(path, env.panelUrl), 303);
}

/**
 * For Route Handlers behind the Panel: the proxy already keeps strangers out, but a handler that changes
 * data checks for itself. Either a refusal to return, or a redirect helper for the happy path.
 */
export async function ownerOr401(
  request: NextRequest,
): Promise<{ refused: Response } | { refused?: undefined; redirectTo: (path: string) => NextResponse }> {
  // The session lives in a cookie, so a form posted from another site must not count. Browsers send
  // Origin on every POST; when it is there it has to be the Panel itself.
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(env.panelUrl).origin) {
    return { refused: new Response("Forbidden", { status: 403 }) };
  }
  if (!readSession(request.cookies.get(SESSION_COOKIE)?.value)) {
    return { refused: new Response("Unauthorized", { status: 401 }) };
  }
  return { redirectTo };
}

/** For pages: the signed-in Owner's email, or null for anyone else. */
export async function ownerEmail(): Promise<string | null> {
  return readSession((await cookies()).get(SESSION_COOKIE)?.value)?.email ?? null;
}

/** For Panel pages: the Owner's email, or a redirect to sign-in. */
export async function requireOwner(): Promise<string> {
  return (await ownerEmail()) ?? redirect(loginPath());
}
