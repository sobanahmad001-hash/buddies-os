-- Apply once before enabling the XM desktop connector.
create table if not exists public.trading_mt5_feeds (
  user_id uuid primary key references auth.users(id) on delete cascade,
  token_hash text not null unique,
  observed_ms bigint not null default 0,
  received_at timestamptz,
  bars jsonb
);
alter table public.trading_mt5_feeds enable row level security;
revoke all on public.trading_mt5_feeds from public, anon, authenticated;
grant select, insert, update on public.trading_mt5_feeds to service_role;
