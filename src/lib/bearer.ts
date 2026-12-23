import { createHash, timingSafeEqual } from "node:crypto";

function digest(value: string): Buffer {
  return createHash("sha256").update(value).digest();
}

/** Constant-time compare of two secrets, whatever their lengths. */
export function secretsEqual(presented: string, expected: string): boolean {
  return timingSafeEqual(digest(presented), digest(expected));
}

/** True when the request's bearer token equals `expected`. */
export function bearerTokenMatches(request: Request, expected: string): boolean {
  const header = request.headers.get("authorization") ?? "";
  return secretsEqual(header.startsWith("Bearer ") ? header.slice("Bearer ".length) : "", expected);
}
