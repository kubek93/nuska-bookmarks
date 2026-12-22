-- The schema as it stood when the database moved from Supabase to Railway (ADR 0006).
create type item_source as enum ('x', 'instagram', 'youtube', 'facebook', 'allegro', 'amazon', 'web', 'upload');
create type item_status as enum ('pending', 'done', 'failed');

create table items (
  id uuid primary key default gen_random_uuid(),
  source item_source not null,
  url text,
  normalized_url text unique,
  -- For an Upload: the first file; item_files lists the whole collection.
  storage_path text,
  mime_type text,
  -- The Shortcut tags every file of one share with the same key, so later files find their Item.
  batch text,
  status item_status not null default 'pending',
  attempts integer not null default 0,
  title text,
  description text,
  recap text,
  category text,
  saved_at timestamptz not null default now(),
  digest_day date not null,
  error text,
  constraint items_link_or_upload check (
    (source = 'upload' and storage_path is not null and url is null)
    or (source <> 'upload' and url is not null and normalized_url is not null)
  )
);
create index items_digest_day_idx on items (digest_day);
create index items_status_idx on items (status);
create index items_batch_idx on items (batch) where batch is not null;

create table item_files (
  item_id uuid not null references items (id) on delete cascade,
  position integer not null,
  path text not null,
  mime_type text not null,
  primary key (item_id, position)
);

-- Who receives the Digest. Recipients never log in.
create table recipients (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  created_at timestamptz not null default now()
);
-- One mailbox, one Recipient, whatever the spelling.
create unique index recipients_email_lower_idx on recipients (lower(email));

-- One row per Digest Day; sent_at is set once every Recipient has received it.
create table digests (
  digest_day date primary key,
  sent_at timestamptz,
  item_count integer not null default 0,
  recipient_count integer not null default 0
);

-- One row per email actually handed to Resend, claimed before sending, so no Recipient ever gets a
-- Digest Day twice: not from a doubled cron invocation, not from a retry after a partial failure.
create table digest_sends (
  digest_day date not null references digests (digest_day) on delete cascade,
  email text not null,
  sent_at timestamptz not null default now(),
  primary key (digest_day, email)
);
