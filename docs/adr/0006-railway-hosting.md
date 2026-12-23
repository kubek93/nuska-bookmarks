# Everything runs on Railway: app, database, files, cron; the login is the app's own

Decided by the Owner on 2026-12-22; supersedes the Vercel and Supabase parts of ADR 0001. One Railway project in Amsterdam:

- `web`: this repo, `next start`, one replica.
- `Postgres`: Railway's Postgres, reachable only over the private network.
- `uploads`: a private, S3-compatible bucket. Files are written and read through presigned URLs, as before (ADR 0004).
- `cron`: a stock `curl` image that calls `/api/cron/retry` and `/api/cron/digest` on `web` over the private network at 04:00, 05:00 and 06:00 UTC, then exits. It takes `CRON_SECRET` from `web` by reference.

**Database access** is plain SQL through `postgres`, with migrations in `db/migrations` applied before each deploy. The Supabase client went through PostgREST, which Railway does not have.

**Login**: Railway has no auth service, and there is exactly one account. The Owner's email and password are environment variables; a session is a signed cookie, and nothing about it is stored. Changing the password ends every session. The Google sign-in that was prepared but never enabled is gone. Considered: an auth library with user tables (rejected: machinery for many accounts, for one).

**Cron**: the jobs stay HTTP routes with their Warsaw-hour gate, so the cron service holds no code and needs no build. Considered: a scheduler inside the web process (rejected: a restart at the wrong minute loses the Digest) and building the repo a second time for cron (rejected: a full build to make two requests).

Consequences: a Summary is still written after the response, but in a process that keeps running, so there is no five-minute limit and a batch over all Failed Items is possible. A deploy stops that process: Next finishes pending `after()` work on SIGTERM within the draining time, and what is still cut short is picked up by the daily retry as stuck Pending. The sign-in limit is kept in memory, so the app must stay at one replica or move it. Railway may start a schedule a few minutes late, which the hour gate allows for. Service settings live in Railway, not in the repo, and are listed in the README. Railway's own backups need a bigger plan, so a weekly service copies the database and the files to Cloudflare R2: a copy next to the original would be lost with the project or the account.
