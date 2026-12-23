#!/usr/bin/env bash
# One-off: copies the rows and files from the old Supabase project to Railway. Only reads from Supabase.
#   scripts/copy-from-supabase.sh <railway-project-id> <supabase-project-ref>
# Safe to run again: it adds what is new and never touches an Item that is already done on Railway.
set -euo pipefail

project=${1:?railway project id}; ref=${2:?supabase project ref}
cd "$(dirname "$0")/.."

SUPABASE_URL="https://$ref.supabase.co"
SUPABASE_SERVICE_ROLE_KEY=$(supabase projects api-keys --project-ref "$ref" --reveal -o json </dev/null | node -e '
  const parsed = JSON.parse(require("fs").readFileSync(0, "utf8"));
  const keys = Array.isArray(parsed) ? parsed : parsed.keys;
  process.stdout.write(keys.find((key) => key.name === "service_role").api_key);')
export SUPABASE_URL SUPABASE_SERVICE_ROLE_KEY

# The database has no public address: reach it through an SSH tunnel for as long as this script runs.
port=55499
log=$(mktemp)
railway connect Postgres --project "$project" --environment production --tunnel-only --port $port </dev/null >"$log" 2>&1 &
tunnel=$!
trap 'kill $tunnel 2>/dev/null || true; rm -f "$log"' EXIT
for _ in $(seq 60); do
  if nc -z 127.0.0.1 $port 2>/dev/null; then break; fi
  if ! kill -0 $tunnel 2>/dev/null; then
    echo "No tunnel to the database. Is an SSH key registered (railway ssh keys add)?" >&2; exit 1
  fi
  sleep 1
done

# The bucket's settings come from `web`, the database's from `Postgres`; only the host differs through the tunnel.
export project port
on() { railway run --project "$project" --environment production --service "$1" -- "${@:2}"; }
export -f on
on web bash -c 'on Postgres bash -c "
  export DATABASE_URL=\"postgresql://\$PGUSER:\$PGPASSWORD@127.0.0.1:$port/\$PGDATABASE\"
  node scripts/copy-from-supabase.mjs"'
