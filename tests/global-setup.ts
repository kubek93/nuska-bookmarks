import { config } from "dotenv";
import path from "node:path";
import { prepare } from "../scripts/local-setup.mjs";

/** The local database and bucket are brought up to date once per run. */
export default async function setup() {
  const { parsed } = config({ path: path.resolve(import.meta.dirname, "..", ".env.test") });
  await prepare(parsed);
}
