import { describe, expect, it } from "vitest";
import { isOwnerEmail, loginPath } from "./owner";

const OWNER = "owner@example.com";

describe("isOwnerEmail", () => {
  it.each([
    ["the exact allowlisted address", "owner@example.com", true],
    ["a different case", "Owner@Example.com", true],
    ["surrounding whitespace", "  owner@example.com ", true],
    ["another address", "someone@example.com", false],
    ["a look-alike", "owner@example.com.evil.net", false],
    ["no address", null, false],
    ["an empty address", "", false],
  ])("%s", (_name, email, expected) => {
    expect(isOwnerEmail(email, OWNER)).toBe(expected);
  });
});

describe("loginPath", () => {
  it("carries the reason for landing on sign-in", () => {
    expect(loginPath()).toBe("/login");
    expect(loginPath("error")).toBe("/login?error=1");
    expect(loginPath("wait")).toBe("/login?wait=1");
  });
});
