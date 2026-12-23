import postgres, { type Sql } from "postgres";
import { env } from "./env";

const asText = (oid: number, parse: (raw: string) => string) => ({
  to: oid,
  from: [oid],
  serialize: (value: unknown) => (value instanceof Date ? value.toISOString() : String(value)),
  parse,
});

function connect(): Sql {
  return postgres(env.databaseUrl, {
    // Days and moments travel through the application as text, the way the domain types declare them:
    // a Digest Day as YYYY-MM-DD, a moment as ISO 8601 in UTC.
    types: {
      date: asText(1082, (raw) => raw),
      timestamptz: asText(1184, (raw) => raw.replace(" ", "T").replace(/([+-]\d{2})$/, "$1:00")),
    },
    connection: { TimeZone: "UTC" },
  }) as unknown as Sql;
}

const shared = globalThis as { __sql?: Sql };

/** The database. One pool per process; `next dev` reloads modules, hence the global. Connects on first use. */
export const sql: Sql = (shared.__sql ??= connect());

/** True when `error` is Postgres refusing a row whose unique value is already there. */
export function isUniqueViolation(error: unknown): boolean {
  return error instanceof postgres.PostgresError && error.code === "23505";
}
