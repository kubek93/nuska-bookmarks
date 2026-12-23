/** True when `email` is the Owner's address. Case and surrounding whitespace do not matter. */
export function isOwnerEmail(email: string | null | undefined, ownerEmail: string): boolean {
  return !!email && email.trim().toLowerCase() === ownerEmail.trim().toLowerCase();
}

/** The sign-in page, after a failed sign-in with the message why. */
export function loginPath(reason?: "error" | "wait"): string {
  return reason ? `/login?${reason}=1` : "/login";
}
