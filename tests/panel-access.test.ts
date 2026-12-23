import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { POST as logout } from "@/app/auth/logout/route";
import { createSession, readSession, SESSION_COOKIE } from "@/panel/session";
import { proxy } from "@/proxy";
import { panelRequest, sessionCookiesFor } from "./session";

const OWNER = process.env.OWNER_EMAIL!;
const LOGIN = `${process.env.PANEL_URL}/login`;
const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1000);

describe("the Panel's front door (proxy)", () => {
  it("sends an anonymous visitor to sign-in, on the public address rather than the container's own", () => {
    const res = proxy(new NextRequest("http://0.0.0.0:8080/panel"));

    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe(LOGIN);
  });

  it("lets an anonymous visitor see the public pages, the sign-in page and the auth routes", () => {
    for (const path of ["/", "/?category=AI", "/p/some-id", "/login", "/auth/login"]) {
      expect(proxy(panelRequest(path)).headers.get("location")).toBeNull();
    }
  });

  it("lets the Owner through, without touching a fresh session", async () => {
    const res = proxy(panelRequest("/panel?category=AI", await sessionCookiesFor(OWNER)));

    expect(res.status).toBe(200);
    expect(res.headers.get("location")).toBeNull();
    expect(res.cookies.getAll()).toEqual([]);
  });

  it("renews a session in use, except on sign-out", async () => {
    const cookies = await sessionCookiesFor(OWNER, daysAgo(29));

    const renewed = proxy(panelRequest("/panel", cookies)).cookies.get(SESSION_COOKIE);
    expect(readSession(renewed?.value)).toEqual({ email: OWNER, renew: false });
    expect(proxy(panelRequest("/auth/logout", cookies)).cookies.getAll()).toEqual([]);
  });

  it("refuses a session that has expired, on every page", async () => {
    const cookies = await sessionCookiesFor(OWNER, daysAgo(31));
    for (const path of ["/panel", "/items/some-id", "/recipients"]) {
      expect(proxy(panelRequest(path, cookies)).headers.get("location")).toBe(LOGIN);
    }
  });

  it("refuses a session of someone who is not the Owner, and a forged one", async () => {
    const forgedPayload = Buffer.from(JSON.stringify({ email: OWNER, at: Date.now() })).toString("base64url");
    const [, signature] = createSession("stranger@example.com").split(".");
    const values = [
      createSession("stranger@example.com"),
      `${forgedPayload}.${signature}`,
      `${forgedPayload}.`,
      `${createSession(OWNER)}x`,
      `${createSession(OWNER)}.x`,
      "garbage",
    ];
    for (const value of values) {
      expect(proxy(panelRequest("/panel", [{ name: SESSION_COOKIE, value }])).headers.get("location")).toBe(LOGIN);
    }
  });
});

describe("POST /auth/logout", () => {
  it("clears the session and returns to sign-in", async () => {
    const res = await logout();

    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe(LOGIN);
    expect(res.cookies.get(SESSION_COOKIE)).toMatchObject({ value: "", maxAge: 0 });
  });
});
