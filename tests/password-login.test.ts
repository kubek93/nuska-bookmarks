import { describe, expect, it } from "vitest";
import { POST as login } from "@/app/auth/login/route";
import { SESSION_COOKIE } from "@/panel/session";
import { proxy } from "@/proxy";
import { formRequest, panelRequest } from "./session";

const OWNER = process.env.OWNER_EMAIL!;
const PASSWORD = process.env.OWNER_PASSWORD!;
const PANEL = process.env.PANEL_URL!;

function signIn(email: string, password: string, address = "203.0.113.1") {
  const request = formRequest("/auth/login", { email, password });
  request.headers.set("x-real-ip", address);
  return login(request);
}

describe("POST /auth/login", () => {
  it("signs the Owner in with email and password and opens the Panel", async () => {
    const res = await signIn(` ${OWNER.toUpperCase()}`, PASSWORD);

    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe(`${PANEL}/panel`);
    const session = res.cookies.get(SESSION_COOKIE)!;
    expect(session).toMatchObject({ httpOnly: true, secure: true, sameSite: "lax", path: "/" });

    // The cookie it set is a working session: the proxy lets the browser through.
    expect(proxy(panelRequest("/panel", [{ name: session.name, value: session.value }])).status).toBe(200);
  });

  it.each([
    ["a wrong password", OWNER, "nie-to"],
    ["another address with the right password", "stranger@example.com", PASSWORD],
    ["an empty form", "", ""],
  ])("refuses %s, with no session", async (_name, email, password) => {
    const res = await signIn(email, password);

    expect(res.headers.get("location")).toBe(`${PANEL}/login?error=1`);
    expect(res.cookies.getAll()).toEqual([]);
  });

  it("stops trying passwords for an address after ten failures, not for others", async () => {
    for (let n = 0; n < 10; n++) await signIn(OWNER, `zgaduję-${n}`, "203.0.113.66");

    expect((await signIn(OWNER, PASSWORD, "203.0.113.66")).headers.get("location")).toBe(`${PANEL}/login?wait=1`);
    expect((await signIn(OWNER, PASSWORD, "203.0.113.67")).headers.get("location")).toBe(`${PANEL}/panel`);
  });
});
