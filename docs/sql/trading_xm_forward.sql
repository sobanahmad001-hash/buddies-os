create table public.trading_xm_forward (
 user_id uuid primary key references auth.users(id) on delete cascade,
 snapshot jsonb not null,
 received_at timestamptz not null default now()
);
alter table public.trading_xm_forward enable row level security;
revoke all on public.trading_xm_forward from public,anon,authenticated;
grant select on public.trading_xm_forward to authenticated;
grant select,insert,update on public.trading_xm_forward to service_role;
create policy read_own_forward on public.trading_xm_forward for select to authenticated using (user_id=(select auth.uid()));
