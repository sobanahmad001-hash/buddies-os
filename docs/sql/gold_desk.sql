create table public.trading_gold_desk (
 user_id uuid primary key references auth.users(id) on delete cascade,
 frames jsonb, observed_ms bigint not null default 0, settings jsonb not null default '{}',
 notes text not null default '', news jsonb, news_at timestamptz
);
create table public.trading_gold_events (
 user_id uuid references auth.users(id) on delete cascade,
 id text not null, evidence jsonb not null, created_at timestamptz not null default now(),
 decision text, review text, delivery text, primary key(user_id,id)
);
create index trading_gold_recent on public.trading_gold_events(user_id,created_at desc);
alter table public.trading_gold_desk enable row level security;
alter table public.trading_gold_events enable row level security;
revoke all on public.trading_gold_desk,public.trading_gold_events from anon,authenticated,public;
grant select,insert,update on public.trading_gold_desk,public.trading_gold_events to service_role;
