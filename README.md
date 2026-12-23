# nuska-bookmarks

Things saved from X, Instagram, the web and the camera roll become Items, get an AI Summary in Polish and go out as a daily Digest email. Vocabulary: `CONTEXT.md`. Decisions: `docs/adr/`. Parameters: `docs/spec.md`.

## Running locally

Requirements: Node 24, pnpm, Docker.

```
pnpm install
pnpm services           # local Postgres and S3 server (compose.yaml), migrated and with the bucket
cp .env.example .env.local
```

In `.env.local` pick any values for `INGEST_TOKEN`, `CRON_SECRET`, `SESSION_SECRET`, `OWNER_EMAIL` and `OWNER_PASSWORD`, and set `OPENROUTER_API_KEY` (the model id in `OPENROUTER_MODEL` can stay as in the example), `FIRECRAWL_API_KEY` (free tier at firecrawl.dev) and `APIFY_TOKEN` (the actor in `APIFY_ACTOR` can stay as in the example). Then:

```
pnpm dev
```

Save a link:

```
curl -X POST http://localhost:3000/api/ingest/link \
  -H "Authorization: Bearer $INGEST_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"url":"https://x.com/someone/status/123"}'
```

The response is `{"status":"created","id":"..."}` the first time and `{"status":"duplicate","id":"..."}` afterwards. `url` may also be a list of links or a text containing one (that is what the Shortcut's "Get URLs from Input" produces); the first link wins.

Save a photo or video (what the Shortcut does in three calls; the file never passes through the app, ADR 0004):

```
# 1. ask for a signed upload URL
curl -X POST http://localhost:3000/api/ingest/upload-url -H "Authorization: Bearer $INGEST_TOKEN" \
  -H "Content-Type: application/json" -d '{"filename":"IMG_0001.jpg","mimeType":"image/jpeg"}'
# → {"uploadUrl":"...","path":"2026/09/<uuid>-IMG_0001.jpg"}
# 2. PUT the file there
curl -X PUT "$uploadUrl" -H "Content-Type: image/jpeg" --data-binary @IMG_0001.jpg
# 3. register the Item
curl -X POST http://localhost:3000/api/ingest/upload -H "Authorization: Bearer $INGEST_TOKEN" \
  -H "Content-Type: application/json" -d '{"path":"2026/09/<uuid>-IMG_0001.jpg","mimeType":"image/jpeg"}'
```

Several files shared at once form one Item, a collection: the Shortcut registers each file with the same `batch` key (`{"path":…,"batch":"IMG_0073_IMG_0074_IMG_0075"}`, the name iOS gives the whole share; the first answer is `created`, the next ones `added`), then calls `POST /api/ingest/upload/done` with `{"batch":…}` so the Summary is written once every file is in. A batch stays open for 15 minutes after its first file. The photos and videos are analysed together and shown together as a gallery. Registering an empty file answers 400.

Accepted types: JPEG, PNG, WebP, MP4, QuickTime; the Shortcut converts HEIC to JPEG first. Uploads are never deduplicated. An uploaded video above about 15 MB cannot be analysed (ADR 0005) and ends Failed; an X or Instagram video that large is skipped instead (X first tries a smaller variant of the same video), and the Item is summarised from the text and the thumbnail with a note that the video was not watched. A created Item is analysed in the background: its Source is read (X posts through FxTwitter, Instagram posts and Reels through an Apify actor, web pages as Markdown through Firecrawl, YouTube links straight to the model as video; other videos are downloaded and sent inline, see ADR 0005), the content goes to the model configured in `OPENROUTER_MODEL`, and the row ends up `done` with a Polish title, description, recap and Category, or `failed` with the error text and one more attempt counted.

## Shortcuts

The three iOS Shortcuts ("Nuska Zapisz link", "Nuska Zapisz zdjęcie", "Nuska Zapisz wideo") are generated, not hand-made, so the token and the address live in one place:

```
python3 shortcuts/build.py            # reads INGEST_TOKEN from .env, signs with the macOS `shortcuts` tool
python3 shortcuts/build.py --base https://staging.example --out /tmp/shortcuts
```

The signed files land in `shortcuts/` (ignored by git, because they embed the token) and in `~/Downloads`; AirDrop them to the phone, open each once to import, then they appear in the share sheet. The link Shortcut sends the shared text as it is; the photo Shortcut converts every photo to JPEG at quality 0.7 and registers them as one collection; the video Shortcut sends one file. The comments at the end of `shortcuts/build.py` list which Shortcuts actions do and do not work on the Owner's device.

## Public page

`/` is open to everyone: every Item that has a Summary, as tiles (title, the one-sentence recap, Source and Category with their icons) in sections per Digest Day, newest first, with Category and Source filters that show counts (`/?category=Kuchnia&source=web`; folded behind a "Filtry" label on phones). A tile opens `/p/<id>`: the sentence, the summary, the source embedded (X and Instagram widgets, YouTube player, the file itself for an Upload, a link card otherwise) and a large "Otwórz" button. Items still Pending or Failed never appear there.

## Panel

Server-rendered pages at `/panel`. Sign-in is email and password (`POST /auth/login`) for the one account there is, `OWNER_EMAIL` with `OWNER_PASSWORD`; ten failures from one address lock that address out for a quarter of an hour. A session is a signed cookie (`src/panel/session.ts`) that ends after 30 days without a visit, or as soon as the password changes. `src/proxy.ts` sends anyone without one to `/login`; each page and each route that changes data then checks for itself.

The Item list is filtered by Category and by Digest Day range (the day an Item belongs to in the Digest, 03:00 to 03:00) through the query string (`/?category=Kuchnia&from=2026-09-01&to=2026-09-30`).

Above the list, "Odczytaj wszystkie ponownie" reads every Failed Item again (`POST /panel/retry-failed`), three at a time in the background, also those that have used up their three attempts; the count starts anew. An Item keeps its saved date and Digest Day, so it appears on the public page under the day it was saved, and a Digest already sent is not sent again.

## Deployment (Railway)

One Railway project: `web`, `cron`, `Postgres` and the bucket `uploads` (ADR 0006). The settings live in Railway:

| Setting | `web` | `cron` |
|---|---|---|
| Source | this repo, Railpack builder | image `curlimages/curl` |
| Start command | `node_modules/.bin/next start` (not through pnpm, so SIGTERM reaches Next) | see below |
| Before each deploy | `node scripts/migrate.mjs` | none |
| Schedule | none | `0 4,5,6 * * *` (UTC) |
| Region | Amsterdam (`europe-west4-drams3a`), one replica | the same |
| Healthcheck | `/login` | none |
| Draining | 120 s, so Summaries being written can finish | none |
| Restart policy | on failure | never |

```
sh -c 'r=0; for job in retry digest; do curl -fsS --max-time 900 -H "Authorization: Bearer $CRON_SECRET" "$WEB_URL/api/cron/$job" || r=1; done; exit $r'
```

Variables of `web`: everything in `.env.example` plus `PORT=3000`; the build needs them too. `DATABASE_URL` and the `S3_*` ones are references (`${{Postgres.DATABASE_URL}}`, `${{uploads.ENDPOINT}}`, `REGION`, `BUCKET`, `ACCESS_KEY_ID`, `SECRET_ACCESS_KEY`), without `S3_PATH_STYLE`; `scripts/railway-variables.sh` fills the secrets from `.env`. `PANEL_URL` must be the address in the browser: redirects, the form origin check and the Digest's links are built from it. `cron` has `CRON_SECRET=${{web.CRON_SECRET}}` and `WEB_URL=http://${{web.RAILWAY_PRIVATE_DOMAIN}}:${{web.PORT}}`.

The database has no public address. To look inside: `railway connect Postgres`.

### Backups

Railway backs nothing up on this plan, so the service `backup` (image `postgres:18-alpine`, schedule `0 2 * * 0`, restart policy never) copies everything to the private bucket `nuska-backups` on Cloudflare R2, outside Railway. It keeps the last eight weekly database dumps (`db-0.dump` to `db-7.dump`, overwritten in turn) and a copy of every uploaded file under `uploads/`; a file deleted in the Panel stays there. Start command:

```
sh -c 'set -e; apk add -q --no-cache rclone; pg_dump -Fc -f /tmp/db.dump "$DATABASE_URL"; pg_restore -l /tmp/db.dump >/dev/null; key=db-$(( $(date +%s) / 604800 % 8 )).dump; rclone copyto /tmp/db.dump "r2:$R2_BUCKET/$key"; rclone copy "railway:$S3_BUCKET" "r2:$R2_BUCKET/uploads" --exclude "backups/**"; echo "saved $key, $(wc -c </tmp/db.dump) bytes; files kept: $(rclone lsf -R --files-only "r2:$R2_BUCKET/uploads" | wc -l)"'
```

Its variables are references to `Postgres` and `web`, the `RCLONE_CONFIG_*` settings of both buckets, and an R2 key that reaches only `nuska-backups`.

`scripts/backup.sh <railway-project-id>` makes the same copy on this computer, in `~/Backups/nuska-bookmarks`. To restore a dump into an empty database: `pg_restore --no-owner --exit-on-error -d "$DATABASE_URL" db.dump`.

## Cron jobs

Called by the `cron` service on Railway with `CRON_SECRET` as a bearer token. Railway schedules run in UTC, so the service calls both routes at 04:00, 05:00 and 06:00 UTC and each route only acts when the Europe/Warsaw clock matches:

- `/api/cron/retry`, 06:00 Europe/Warsaw: re-runs the Summary for every Failed Item with fewer than three attempts and every Item stuck Pending for over an hour.
- `/api/cron/digest`, 07:00 Europe/Warsaw: sends the Digest for the Digest Day that ended at 03:00 to every Recipient through Resend (`RESEND_API_KEY`, sender in `DIGEST_FROM`, links to Uploads built from `PANEL_URL`). Every email is recorded in `digest_sends` before it is handed to Resend and the day is marked sent in `digests` once all Recipients have theirs, so neither a doubled invocation nor a retry after a partial failure sends anyone a Digest Day twice. Recipients are managed on the Panel's `/recipients` page (add, remove); the Digest goes to whoever is on the list at send time.

Run one locally: `curl -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/cron/retry` (outside the Warsaw hour it answers `{"skipped":true}`).

## External services

| Service | Used for | Plan | What one Item costs |
|---|---|---|---|
| [Railway](https://railway.com) | the app, Postgres, the files, the two cron jobs | pay for the CPU, memory and disk used; files $0.015 per GB a month | next to nothing |
| [OpenRouter](https://openrouter.ai) → Gemini 3.5 Flash Lite | the Summary (text, images, video, YouTube by URL, pinned to Google AI Studio) | pay per token: $0.30 per million input, $2.50 per million output | see below |
| [FxTwitter](https://github.com/FxEmbed/FxEmbed) | X posts: text, photos, video variants | free public API | nothing |
| [Apify](https://apify.com) `apify/instagram-scraper` | Instagram posts and Reels | pay per result: $2.30 per 1 000 ($2.70 on the Free plan) | about $0.0025 |
| [Firecrawl](https://firecrawl.dev) | web pages as Markdown (also Facebook, Allegro, Amazon) | Free: 1 000 credits a month; Hobby $19 for 5 000 | 1 credit a page: nothing on Free, about $0.004 on Hobby |
| [Resend](https://resend.com) | the Digest email | Free: 3 000 emails a month | nothing |
| Apple Shortcuts | sharing from the phone | free | nothing |

Prices as listed by the providers on 2026-09-27 (the model: 2026-12-22); check them before relying on the numbers.

**The cost of one Item** is almost entirely the model: the instructions are about 400 tokens, the answer about 400 tokens ($0.001), and the content adds what the table says. Gemini counts about 258 tokens per image, about 263 tokens per second of video and 32 per second of audio.

| Kind of Item | Tokens in | Estimate |
|---|---|---|
| X post, text or photo | under 1 000 | $0.001 |
| Web page (6 000 tokens of Markdown) | 6 000 | $0.003, plus $0.004 on Firecrawl Hobby |
| Instagram photo | under 1 000 | $0.001, plus $0.0025 on Apify |
| Instagram Reel, 30 s | 9 000 | $0.004, plus $0.0025 on Apify |
| X video, 3 min (the variant that fits) | 50 000 | $0.016 |
| Uploaded photo | under 1 000 | $0.001 |
| Uploaded video, 1 min | 18 000 | $0.006 |
| YouTube video, 10 min | 180 000 | $0.055 |

So a typical Item costs a fraction of a cent to about two cents, and a ten-minute YouTube video about five cents. Twenty Items a day come to a few dollars a month on top of the fixed plans.

## Tests

Tests need the local services running (`pnpm services`); each run applies new migrations first. They read `.env.test`, which points there, and they empty the tables, the ones `pnpm dev` uses too.

```
pnpm test               # everything
pnpm exec vitest run src/domain    # only the pure-function tables
pnpm typecheck
pnpm lint
```

HTTP tests call the route handlers directly with a `Request` and assert on the response and on rows in the local database. Every outbound call (FxTwitter, Apify, Firecrawl, video CDNs, OpenRouter) is intercepted by `msw` with recorded fixtures under `tests/fixtures`; an unexpected external request is rejected instead of reaching the network. Pure functions (URL normalisation, Source detection, Digest Day, Category) have table-driven unit tests next to their source.

A new migration is a new file in `db/migrations`, applied by `pnpm migrate` (with `DATABASE_URL` set), by the tests and by each deploy. Never edit one that has been deployed.
