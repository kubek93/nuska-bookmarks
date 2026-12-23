import type { NextRequest } from "next/server";
import { afterResponse } from "@/lib/after-response";
import { ownerOr401 } from "@/panel/auth";
import { reopenFailedItems, summarizeItems } from "@/retry";

/** The Owner asks for every Failed Item to be read again, whatever its attempt count. */
export async function POST(request: NextRequest) {
  const owner = await ownerOr401(request);
  if (owner.refused) return owner.refused;

  const ids = await reopenFailedItems();
  afterResponse(() => summarizeItems(ids));
  return owner.redirectTo("/panel");
}
