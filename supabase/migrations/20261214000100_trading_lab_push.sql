create table public.trading_push_keys (
 id integer primary key check(id=1), public_key text not null, private_key text not null
);
create table public.trading_push_devices (
 id text primary key, user_id uuid not null references auth.users(id) on delete cascade,
 endpoint text not null, last_test timestamptz, status text not null default 'enabled'
);
alter table public.trading_push_keys enable row level security;
alter table public.trading_push_devices enable row level security;
revoke all on public.trading_push_keys, public.trading_push_devices from public, anon, authenticated;
grant select,insert on public.trading_push_keys to service_role;
grant select,insert,update,delete on public.trading_push_devices to service_role;
