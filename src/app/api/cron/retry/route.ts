import { cronGate } from "@/lib/cron-auth";
import { retryStuckItems } from "@/retry";

/** Called at 04:00, 05:00 and 06:00 UTC by the `cron` service; one of them is 06:00 Europe/Warsaw. */
const RUNS_AT_WARSAW_HOUR = 6;

export async function GET(request: Request) {
  const gate = cronGate(request, RUNS_AT_WARSAW_HOUR);
  if (gate) return gate;
  const { retried } = await retryStuckItems();
  return Response.json({ retried: retried.length });
}
