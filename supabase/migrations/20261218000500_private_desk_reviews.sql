-- Immutable personal observations. A retry cannot duplicate a review and two
-- devices cannot silently fork the same previous review.
create table public.trading_desk_reviews (
  user_id uuid not null references auth.users(id) on delete cascade,
  id uuid not null,
  previous_id uuid,
  created_at timestamptz not null default now(),
  evidence jsonb not null check (jsonb_typeof(evidence)='object' and octet_length(evidence::text)<50000),
  reflection jsonb not null check (jsonb_typeof(reflection)='object' and octet_length(reflection::text)<12000),
  primary key(user_id,id),
  foreign key(user_id,previous_id) references public.trading_desk_reviews(user_id,id),
  unique nulls not distinct (user_id,previous_id),
  check (id is distinct from previous_id)
);
create index trading_desk_recent on public.trading_desk_reviews(user_id,created_at desc);
alter table public.trading_desk_reviews enable row level security;
revoke all on public.trading_desk_reviews from public,anon,authenticated,service_role;
grant select,insert on public.trading_desk_reviews to service_role;
