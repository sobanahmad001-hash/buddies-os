alter table public.trading_mt5_feeds add column if not exists journal_token_hash text unique;
create table if not exists public.trading_xm_fills (
 user_id uuid not null references auth.users(id) on delete cascade,
 ticket text not null, position_id text not null, symbol text not null check(symbol in ('GOLD','ETHUSD')),
 time_msc bigint not null, side text not null, entry_kind smallint not null, lots numeric not null,
 price numeric not null, profit numeric not null, commission numeric not null, swap numeric not null, fee numeric not null,
 currency text not null, primary key(user_id,ticket)
);
create table if not exists public.trading_xm_calendar (
 user_id uuid primary key references auth.users(id) on delete cascade, snapshot jsonb not null
);
alter table public.trading_xm_fills enable row level security;
alter table public.trading_xm_calendar enable row level security;
revoke all on public.trading_xm_fills,public.trading_xm_calendar from public,anon,authenticated;
grant select on public.trading_xm_fills,public.trading_xm_calendar to authenticated;
grant select,insert,update on public.trading_xm_fills,public.trading_xm_calendar to service_role;
create policy xm_fills_read on public.trading_xm_fills for select to authenticated using(user_id=(select auth.uid()));
create policy xm_calendar_read on public.trading_xm_calendar for select to authenticated using(user_id=(select auth.uid()));
