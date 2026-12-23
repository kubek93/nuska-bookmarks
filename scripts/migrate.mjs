// Applies the files in db/migrations that this database has not seen yet, in name order, each in a transaction.
// Railway runs it before every deploy; locally: `pnpm migrate`.
import { readdir, readFile } from "node:fs/promises";
import postgres from "postgres";

const FOLDER = new URL("../db/migrations/", import.meta.url);

export async function migrate(databaseUrl) {
  const sql = postgres(databaseUrl, { max: 1, onnotice: false });
  try {
    await sql`create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())`;
    for (const name of (await readdir(FOLDER)).filter((file) => file.endsWith(".sql")).sort()) {
      const content = await readFile(new URL(name, FOLDER), "utf8");
      await sql.begin(async (tx) => {
        await tx`lock table schema_migrations`; // two deploys at once take turns
        if ((await tx`select 1 from schema_migrations where name = ${name}`).length > 0) return;
        await tx.unsafe(content).simple();
        await tx`insert into schema_migrations (name) values (${name})`;
        console.log("applied", name);
      });
    }
  } finally {
    await sql.end();
  }
}

if (import.meta.main) await migrate(process.env.DATABASE_URL);
