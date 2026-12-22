// Prepares the services of compose.yaml: applies the migrations and creates the bucket when it is missing.
import { AwsClient } from "aws4fetch";
import { migrate } from "./migrate.mjs";

async function createBucket(env) {
  const s3 = new AwsClient({ accessKeyId: env.S3_ACCESS_KEY_ID, secretAccessKey: env.S3_SECRET_ACCESS_KEY, region: env.S3_REGION, service: "s3" });
  const url = `${env.S3_ENDPOINT}/${env.S3_BUCKET}`;
  if ((await s3.fetch(url, { method: "HEAD" })).ok) return;
  const res = await s3.fetch(url, { method: "PUT" });
  if (!res.ok) throw new Error(`Creating the bucket failed with ${res.status}: ${await res.text()}`);
}

export async function prepare(env) {
  await migrate(env.DATABASE_URL);
  await createBucket(env);
}

if (import.meta.main) await prepare(process.env);
