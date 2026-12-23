#!/usr/bin/env bash
# Copies production to this computer: a dump of the database and every file of the bucket. Only reads from Railway.
#   scripts/backup.sh <railway-project-id> [folder]
# Needs the Railway CLI, signed in, with an SSH key registered (`railway ssh keys`).
set -euo pipefail

project=${1:?railway project id}; folder=${2:-$HOME/Backups/nuska-bookmarks}/$(date +%Y-%m-%d-%H%M)
cd "$(dirname "$0")/.."
umask 077
mkdir -p "$folder/uploads"

# base64, because the SSH session is not promised to pass binary data through unchanged.
railway ssh --project "$project" --environment production --service Postgres \
  'set -o pipefail; pg_dump -Fc "$DATABASE_URL" | base64 -w 0; echo; echo dump-complete' </dev/null 2>/dev/null >"$folder/db.b64"
[ "$(tail -1 "$folder/db.b64" | tr -d '\r')" = dump-complete ] || { echo "The database dump is incomplete" >&2; exit 1; }
tail -2 "$folder/db.b64" | head -1 | tr -d '\r' | base64 -d >"$folder/db.dump"
rm "$folder/db.b64"
[ "$(head -c 5 "$folder/db.dump")" = PGDMP ] || { echo "The database dump is not a dump" >&2; exit 1; }
echo "database: $(wc -c <"$folder/db.dump" | tr -d ' ') bytes"

railway run --project "$project" --environment production --service web -- node scripts/backup-files.mjs "$folder/uploads"
echo "saved in $folder"
