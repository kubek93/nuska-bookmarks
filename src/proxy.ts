import { NextResponse, type NextRequest } from "next/server";
import { env } from "@/lib/env";
import { loginPath } from "@/panel/owner";
import { createSession, readSession, SESSION_COOKIE, sessionCookieOptions } from "@/panel/session";

/** The public page at the root, sign-in and the auth routes need no session. */
const OPEN_PATHS = ["/login", "/auth/"];
const isOpen = (pathname: string) => pathname === "/" || pathname.startsWith("/p/") || OPEN_PATHS.some((open) => pathname.startsWith(open));

/** Runs before every page: sends anyone but the Owner to sign-in and keeps a session in use from expiring. */
export function proxy(request: NextRequest) {
  const session = readSession(request.cookies.get(SESSION_COOKIE)?.value);
  const { pathname } = request.nextUrl;
  if (!session && !isOpen(pathname)) {
    // Not `request.url`: behind Railway's edge it may carry the container's own address.
    return NextResponse.redirect(new URL(loginPath(), env.panelUrl));
  }
  const response = NextResponse.next({ request });
  // Not on /auth/: signing out must not be undone by a renewal.
  if (session?.renew && !pathname.startsWith("/auth/")) {
    response.cookies.set(SESSION_COOKIE, createSession(session.email), sessionCookieOptions);
  }
  return response;
}

export const config = {
  // Everything except API routes (they have their own tokens) and static assets.
  matcher: ["/((?!api/|_next/|favicon.ico).*)"],
};
