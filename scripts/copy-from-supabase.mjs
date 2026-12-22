// The work behind copy-from-supabase.sh; every setting comes from the environment.
import { AwsClient } from "aws4fetch";
import postgres from "postgres";
import { migrate } from "./migrate.mjs";

const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY: key, S3_ENDPOINT, S3_BUCKET, S3_REGION, S3_PATH_STYLE } = process.env;
const databaseUrl = process.env.DATABASE_URL;
const PAGE = 500;

async function supabase(path, init = {}) {
  const res = await fetch(SUPABASE_URL + path, { ...init, headers: { apikey: key, authorization: `Bearer ${key}`, ...init.headers } });
  if (!res.ok) throw new Error(`Supabase ${path.split("?")[0]}: ${res.status} ${(await res.text()).slice(0, 200)}`);
  return res;
}

async function readTable(table, order) {
  const rows = [];
  for (;;) {
    const page = await (await supabase(`/rest/v1/${table}?select=*&order=${order}&limit=${PAGE}&offset=${rows.length}`)).json();
    rows.push(...page);
    if (page.length < PAGE) return rows;
  }
}

/** Every file in the bucket; folders come back as entries without an id. */
async function listFiles(prefix = "") {
  const files = [];
  for (let offset = 0; ; offset += PAGE) {
    const res = await supabase("/storage/v1/object/list/uploads", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ prefix, limit: PAGE, offset }),
    });
    const page = await res.json();
    for (const entry of page) {
      const path = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.id === null) files.push(...(await listFiles(path)));
      else files.push({ path, size: entry.metadata.size, type: entry.metadata.mimetype });
    }
    if (page.length < PAGE) return files;
  }
}

const s3 = new AwsClient({ accessKeyId: process.env.S3_ACCESS_KEY_ID, secretAccessKey: process.env.S3_SECRET_ACCESS_KEY, region: S3_REGION, service: "s3" });
function objectUrl(path) {
  const url = new URL(S3_ENDPOINT);
  if (S3_PATH_STYLE === "true") url.pathname = `/${S3_BUCKET}/${path}`;
  else [url.hostname, url.pathname] = [`${S3_BUCKET}.${url.hostname}`, `/${path}`];
  return url;
}
async function sizeInBucket(path) {
  const res = await s3.fetch(objectUrl(path), { method: "HEAD" });
  if (!res.ok && res.status !== 404) throw new Error(`Bucket: ${res.status} for ${path}`);
  return res.ok ? Number(res.headers.get("content-length")) : null;
}

await migrate(databaseUrl);
const sql = postgres(databaseUrl, { max: 1, onnotice: false });

// Files first, so no row ever points at a file that is not there yet.
const files = await listFiles();
for (const { path, size, type } of files) {
  if ((await sizeInBucket(path)) === size) continue;
  const body = await (await supabase(`/storage/v1/object/uploads/${path}`)).arrayBuffer();
  const res = await s3.fetch(objectUrl(path), { method: "PUT", headers: { "content-type": type }, body });
  if (!res.ok) throw new Error(`Bucket refused ${path}: ${res.status} ${await res.text()}`);
  if ((await sizeInBucket(path)) !== size) throw new Error(`${path} arrived with a different size`);
}
console.log(`files: ${files.length} in Supabase, all in the bucket`);

const items = await readTable("items", "saved_at,id");
const tables = [
  ["item_files", await readTable("item_files", "item_id,position")],
  ["recipients", await readTable("recipients", "created_at,id")],
  ["digests", await readTable("digests", "digest_day")],
  ["digest_sends", await readTable("digest_sends", "digest_day,email")],
];
await sql.begin(async (tx) => {
  for (const item of items) {
    // The same link may have been saved on Railway meanwhile under another id; that one stays.
    const [other] = item.normalized_url ? await tx`select id from items where normalized_url = ${item.normalized_url} and id <> ${item.id}` : [];
    if (other) {
      console.log(`skipped ${item.id}: its link is already on Railway as ${other.id}`);
      continue;
    }
    await tx`insert into items ${tx(item)} on conflict (id) do update set ${tx(item)} where items.status <> 'done'`;
  }
  for (const [table, rows] of tables) for (const row of rows) await tx`insert into ${tx(table)} ${tx(row)} on conflict do nothing`;
});

let missing = 0;
for (const [table, rows] of [["items", items], ...tables]) {
  const [{ count }] = await sql`select count(*)::int as count from ${sql(table)}`;
  if (count < rows.length) missing += 1;
  console.log(`${table}: ${rows.length} in Supabase, ${count} on Railway`);
}
const [{ moved }] = await sql`
  select count(*)::int as moved from items join jsonb_to_recordset(${sql.json(items)}::jsonb) as old (id uuid, saved_at timestamptz, digest_day date) using (id)
  where items.saved_at <> old.saved_at or items.digest_day <> old.digest_day`;
console.log(`Items whose saved date or Digest Day differs: ${moved}`);
await sql.end();
if (missing > 0 || moved > 0) process.exitCode = 1;
