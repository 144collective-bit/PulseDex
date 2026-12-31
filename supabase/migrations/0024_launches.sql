-- Coins launched from PulseDEX, and coins a moderator has hidden.
--
-- Run after 0003 (it uses `blocked`). Safe to run twice.
--
-- Neither table can be read or written with the public key: row level security
-- is on with no policies, and the grants are removed as well. Everything goes
-- through api/_routes/launches.js. The checks are a backstop for that file.

create table if not exists public.launches (
  address     text primary key check (address ~ '^0x[0-9a-f]{40}$'),
  creator     text not null check (creator ~ '^0x[0-9a-f]{40}$'),
  tx          text not null unique check (tx ~ '^0x[0-9a-f]{64}$'),
  name        text not null check (char_length(name) between 1 and 32),
  symbol      text not null check (char_length(symbol) between 1 and 12),
  description text check (char_length(description) <= 300),
  image_url   text not null check (image_url like 'https://%' and char_length(image_url) <= 500),
  website     text check (website like 'https://%' and char_length(website) <= 500),
  twitter     text check (twitter like 'https://x.com/%' and char_length(twitter) <= 100),
  telegram    text check (telegram like 'https://t.me/%' and char_length(telegram) <= 100),
  created_at  timestamptz not null default now()
);
create index if not exists launches_creator_created on public.launches (creator, created_at desc);
create index if not exists launches_created on public.launches (created_at desc);

create table if not exists public.hidden_tokens (
  address   text primary key check (address ~ '^0x[0-9a-f]{40}$'),
  hidden_by text not null check (hidden_by ~ '^0x[0-9a-f]{40}$'),
  hidden_at timestamptz not null default now()
);

alter table public.launches enable row level security;
alter table public.hidden_tokens enable row level security;
revoke all on public.launches, public.hidden_tokens from anon, authenticated;
grant select, insert, update, delete on public.launches, public.hidden_tokens to service_role;

notify pgrst, 'reload schema';
