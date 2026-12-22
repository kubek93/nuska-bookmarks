import { redirectTo } from "@/panel/auth";
import { loginPath } from "@/panel/owner";
import { SESSION_COOKIE, sessionCookieOptions } from "@/panel/session";

export async function POST() {
  const response = redirectTo(loginPath());
  response.cookies.set(SESSION_COOKIE, "", { ...sessionCookieOptions, maxAge: 0 });
  return response;
}
