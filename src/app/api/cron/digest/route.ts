import { sendDigest } from "@/digest/send";
import { cronGate } from "@/lib/cron-auth";

/** Called at 04:00, 05:00 and 06:00 UTC by the `cron` service; one of them is 07:00 Europe/Warsaw. */
const RUNS_AT_WARSAW_HOUR = 7;

export async function GET(request: Request) {
  return cronGate(request, RUNS_AT_WARSAW_HOUR) ?? Response.json(await sendDigest());
}
