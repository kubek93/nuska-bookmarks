// The file half of backup.sh: downloads every object of the bucket, except the weekly database dumps.
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { AwsClient } from "aws4fetch";

const { S3_ENDPOINT, S3_BUCKET, S3_REGION, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY } = process.env;
const target = path.resolve(process.argv[2]);
const s3 = new AwsClient({ accessKeyId: S3_ACCESS_KEY_ID, secretAccessKey: S3_SECRET_ACCESS_KEY, region: S3_REGION, service: "s3" });
const bucket = new URL(S3_ENDPOINT);
bucket.hostname = `${S3_BUCKET}.${bucket.hostname}`;

async function get(url) {
  const res = await s3.fetch(url);
  if (!res.ok) throw new Error(`${url.pathname}: ${res.status}`);
  return res;
}

const unescape = (text) => text.replace(/&(amp|lt|gt|quot|apos);/g, (_, name) => ({ amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" })[name]);
const tag = (xml, name) => xml.match(new RegExp(`<${name}>([^<]*)</${name}>`))?.[1];

const objects = [];
for (let token; ; ) {
  const url = new URL("/?list-type=2", bucket);
  if (token) url.searchParams.set("continuation-token", token);
  const xml = await (await get(url)).text();
  for (const [, entry] of xml.matchAll(/<Contents>(.*?)<\/Contents>/gs))
    objects.push({ key: unescape(tag(entry, "Key")), size: Number(tag(entry, "Size")) });
  if (tag(xml, "IsTruncated") !== "true") break;
  token = unescape(tag(xml, "NextContinuationToken"));
}

const files = objects.filter(({ key }) => !key.startsWith("backups/"));
let bytes = 0;
for (const { key, size } of files) {
  const file = path.join(target, key);
  if (!file.startsWith(target + path.sep)) throw new Error(`Refusing to write outside the folder: ${key}`);
  const url = new URL(bucket);
  url.pathname = `/${key}`;
  const body = Buffer.from(await (await get(url)).arrayBuffer());
  if (body.length !== size) throw new Error(`${key}: got ${body.length} of ${size} bytes`);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, body);
  bytes += size;
}
console.log(`files: ${files.length}, ${bytes} bytes`);
