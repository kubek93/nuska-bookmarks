#!/usr/bin/env bash
# Sets the secrets of the `web` service on Railway from an env file. Values are never printed.
#   scripts/railway-variables.sh <railway-project-id> <panel-url> [model] [env-file]
# Asks nothing and deploys nothing. The database and the bucket are references set in Railway itself.
# SESSION_SECRET is made up here, so running this again signs the Owner out.
set -euo pipefail

project=${1:?railway project id}; panel_url=${2:?panel url}; model=${3:-google/gemini-3.5-flash-lite}; file=${4:-.env}

put() { # name value
  [ -n "$2" ] || { echo "No value for $1" >&2; exit 1; }
  printf '%s' "$2" | railway variable set "$1" --stdin --skip-deploys --project "$project" --environment production --service web >/dev/null
  echo "set $1"
}
from_file() { sed -n "s/^$1=//p" "$file" | tail -1 | sed -E "s/^\"(.*)\"\$/\1/; s/^'(.*)'\$/\1/"; }

put PANEL_URL "$panel_url"
put OPENROUTER_MODEL "$model"
put SESSION_SECRET "$(openssl rand -hex 32)"
for name in OWNER_EMAIL OWNER_PASSWORD INGEST_TOKEN OPENROUTER_API_KEY FIRECRAWL_API_KEY APIFY_TOKEN APIFY_ACTOR RESEND_API_KEY DIGEST_FROM CRON_SECRET; do
  put "$name" "$(from_file "$name")"
done
