const MAX_FAILURES = 10;
const WINDOW_MS = 15 * 60 * 1000;

/** Failed sign-ins per address, kept in memory: the app is one process, and a restart may forgive. */
const failures = new Map<string, number[]>();

function recent(address: string, now: number): number[] {
  return (failures.get(address) ?? []).filter((at) => now - at < WINDOW_MS);
}

/** True when this address has failed too often lately to be given another try. */
export function isBlocked(address: string, now = Date.now()): boolean {
  return recent(address, now).length >= MAX_FAILURES;
}

export function recordFailure(address: string, now = Date.now()): void {
  for (const known of failures.keys()) if (recent(known, now).length === 0) failures.delete(known);
  failures.set(address, [...recent(address, now), now]);
}

export function forgetFailures(address: string): void {
  failures.delete(address);
}
