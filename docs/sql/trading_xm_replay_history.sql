create table public.trading_xm_replay_history (
  user_id uuid not null references auth.users(id) on delete cascade,
  symbol text not null check (symbol in ('GOLD','ETHUSD')),
  timeframe text not null check (timeframe in ('M5','H1','D1')),
  csv_gzip text not null,
  primary key(user_id,symbol,timeframe)
);
alter table public.trading_xm_replay_history enable row level security;
revoke all on public.trading_xm_replay_history from public, anon, authenticated;
grant select on public.trading_xm_replay_history to authenticated;
create policy read_own_xm_replay on public.trading_xm_replay_history for select to authenticated using (user_id=(select auth.uid()));
